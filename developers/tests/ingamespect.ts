/* In-game spectator toggle (hotkey hk-showIngameSpectator, top bar button set-ingameSpectator), with the
 * real code cut out of ogario/ogario.v4.js: application.setShowIngameSpectator / setIngameSpectator,
 * LM.addSpect (the premium gate), _lmSpecSetMode, _lmSpecReconcile, flushSpecsData, the start of
 * sendNick (spawn request) and _lmSpawnEndsSpectate (spawned: opcode 32 and the other servers' own cell).
 * Cases: toggle on/off, a multibox unit open (it blocked the spectator), spawn closes the
 * spectator with its flag (the flag alone was cleared and the next toggle did nothing), a spawn only
 * requested or ignored closes nothing, resuming while alive keeps it, the multibox unit survives every
 * spectator toggle and spawn, no premium: no spectator socket. Full Map is played with: on before Play
 * it keeps the same tiles and sockets through spawn, death and respawn, it can be turned on and off
 * while alive without touching the player (section 12 with the real spect.js). With a unit and a spectator open together: the multibox switch keys go only
 * between the main player and the units, the follow / free mode switch reaches the spectator, and
 * starting multibox turns the spectator switch off with its socket. The in-game spectator and Full
 * Map are one exclusive mode (LM._lmSpecSetMode / _lmSpecReconcile); section 11 runs the real spect.js
 * tile lifecycle (failed / refused / captcha slots, lmFullMapHealth, lmFullMapRetry, opcode 18, replay).
 * Sections 9b and 23: multibox with Full Map on (the tiles stay, the unit is controlled by its own
 * number), Full Map off / on while multibox runs, multibox off (LM._lmMbStop), a refused unit; 23b:
 * the switch keys during the real first-spawn hold (Spect._lmSpawnHold) are not undone by that spawn.
 * Section 24: Rotate Map and the teammate orientation with Full Map off / on and 1, 2 and 6 players open.
 * Section 26: a unit's spawn requests by kind (hello, login answer, game over / Background auto-respawn,
 * reconnect, manual respawn) with real 102 packets, and the login popup's lifecycle.
 * node developers/tests/ingamespect.js [ogario.v4.js] */
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import zlib = require('zlib');
import sourcePaths = require('./lib/source-paths');
import testHelpers = require('./lib/test-helpers');
import LC = require('./lib/lifecycle-cover');
import hostHelpers = require('./lib/host-helpers');

const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const { braceBlock } = testHelpers;
/* AUTH-1 lifecycle coverage (section 36; section 11 adds its scenes to lcReps) */
const lcReps: unknown[] = [];
/* the engine's address helpers (stats/history-badges.js, loaded before ws-client.js and app-menu.js) */
const HOST = hostHelpers.hostHelpers();
/* every context's unit machine at the end: no illegal step, no drift (LC.end) */
LC.watch();
const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
let failed = 0;
/* the unit chosen that waits to take the focus (lmMbPendingUnit); 'none' in a file without it */
const pendOf = (c: { lmMbPendingUnit?: () => SpectMock | null }): SpectMock | null => (typeof c.lmMbPendingUnit === 'function' ? c.lmMbPendingUnit() : ('none' as unknown as SpectMock | null));
const check = (name: string, ok: unknown, info?: unknown): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + String(info) + ']')); if (!ok) failed++; };

const block = (start: string, from?: number): string | null => braceBlock(src, start, from);
const appMethods = ['        setShowIngameSpectator() {', '        setShowFullSpectator() {', '        setIngameSpectator() {', '        setFullSpectator() {'].map((m): [string, string | null] => [m, block(m)]);
const lmMethods = ['        addSpect() {', '        _lmSpecEligible() {', '        _lmSpecSetMode(mode) {', '        _lmFullMapModeOff() {', '        _lmFullMapCrowdCheck() {', '        _lmFullMapMissing() {', '        _lmSpecLocal() {', '        _lmSpecReconcile() {', '        flushSpecsData() {', '        _lmSpawnEndsSpectate() {', '        _lmMbStop() {'].map((m): [string, string | null] => [m, block(m)]);
/* sendNick up to the first server-specific join (everything after it only builds the spawn packet) */
const nickStart = src.indexOf('        sendNick(nick) {'), nickEnd = src.indexOf('            // ===== Garix join', nickStart);
/* the helpers are new: an older file without them still runs (and shows the old failures) */
lmMethods.forEach((m) => { if (!m[1] && m[0].indexOf('_lm') >= 0) m[1] = m[0].trim() + ' }'; });
const missing = appMethods.concat(lmMethods).filter((m) => !m[1]).map((m) => m[0].trim());
if (missing.length || nickStart < 0 || nickEnd < 0) { console.log('FAIL code not found: ' + missing.concat(nickStart < 0 || nickEnd < 0 ? ['sendNick'] : []).join(', ')); process.exit(1); }
const sendNick = src.slice(nickStart, nickEnd) + '        },';
/* LMEvents, the player registry (lmMbPlayers) and its helpers, getActiveSpect / lmSetMbUnit: the real
 * ones (an older file without the registry: the stand-ins below) */
const evA = src.indexOf('/* LMEvents: hooks'), evB = src.indexOf('window.OgVer', evA);
const events = evA >= 0 && evB > evA && src.indexOf('var lmMbPlayers', evA) > 0 && src.indexOf('var lmMbPlayers', evA) < evB ? src.slice(evA, evB) : '';

interface SpectMock {
    number: number;
    player: boolean;
    tile: number | null;
    closed: boolean;
    closedByUser?: boolean;
    active?: boolean;
    staticX?: number | null;
    staticY?: number | null;
    isSpectateEnabled?: boolean;
    isFreeSpectate?: boolean;
    freeCalls?: number;
    respawned?: boolean;
    wrong?: boolean;
    respawn: (...a: unknown[]) => unknown;
    sendFreeSpectate: (on?: boolean) => boolean | void;
    closeConnection(): void;
    socket: SocketMock;
    protocolKey?: number | null;
    clientKey?: number | null;
    pingInterval?: number | null;
    mapOffsetFixed?: boolean;
    mapOffsetX?: number;
    mapOffsetY?: number;
    positionController?: number | null;
    sendSpectate: () => boolean | void;
    startStaticPositionController: () => void;
    sendCursor(): void;
    clearAsyncState(): void;
    sendPing: () => void;
    sendPosition: (x: number, y: number) => boolean | void;
    handleMessage: (v: DataView) => void;
    _lmSpawnHold?: boolean;
    isSocketOpen(): boolean;
    _lmTileTick(now?: number): void;
    _lmCoverageOk(now?: number): boolean;
    _lmTileStateNow(now?: number): string;
    _lmTileArrived(...a: unknown[]): unknown;
    _lmServerViewWorld(...a: unknown[]): unknown;
    _lmTileRaw(now?: number): number[];
    _lmOri?: string;
    _lmOriIndex(): number;
    _lmOriVote(c: number, s: string): void;
    _lmOriSet(v: string): void;
    _lmWorldStamp(): number;
    _lmTileTo: (next: unknown, a?: unknown, b?: unknown) => boolean;
    _lmTileState?: string;
    _lmSilent?: unknown;
    _lmCamAt?: number;
    _lmWorldAt?: number;
    _openedAt?: number;
    _reconnectAttempts?: number;
    reconnectTimer?: number | null;
    staticPositionController?: number | null;
    connectionGeneration: number;
    slotId?: number;
    slotEpoch?: number;
    connect(): void;
    resetConnectionState(): void;
    flushCellsData(): void;
    beforecalculation(): void;
    transformReady(): boolean;
    terminate(why?: string): void;
    updateCells(): boolean;
    getOwnPlayerCells(): Array<Record<string, unknown>>;
    targetX?: number;
    targetY?: number;
    sendAction(op: number): boolean;
    handleSendNick(): boolean;
    sendNick(n: string): boolean;
    sendFbToken(t: string): unknown;
    sendAccessToken(t: string, p?: number): unknown;
    sendMessage: (v: DataView) => boolean;
    setMapOffset(a: number, b: number, c: number, d: number): void;
    newID(n: number): number;
    _lmOwnAdd(id: number): void;
    _lmOwnClear(): void;
    _lmOwnIds?: Set<number>;
    _lmOwn?: Array<Record<string, unknown>>;
    _lmAdoptOwn(c: Record<string, unknown>): void;
    _lmUnitSync(s: string): void;
    _lmUnitState?: number;
    _lmSpawnReady(): boolean;
    _lmElStartupStage(): string;
    _lmElSpawnNotice?: { kind: string; [k: string]: unknown } | null;
    _lmElStartupTimer?: number | null;
    _lmArmElStartupNotice(): void;
    annoucementTold?: boolean;
    socketErrorTimer?: number | null;
    _lm102(code: number, opts?: Record<string, unknown>): unknown;
    _lm102Kind(code: number): string;
    _lm102Audits?: number;
    _lmManualPend(): boolean;
    _lmLastSpawnReq: number;
    _lmSpawn(kind: string): boolean;
    _lmSpawnWait(now: number): number;
    _lmSpawnGen?: number;
    _lmSpawnedOnce?: boolean;
    _lmSpawnSeenAt: number;
    _lmRecovered(): boolean;
    _lmPendLogin(p?: string): void;
    _lmPendBound(): boolean;
    _lmHello?: boolean;
    _lmLoginAnswered?: boolean;
    _lmServerClock?: { generation: number; serverMs: number; receivedMono: number; [k: string]: unknown } | null;
    _lmServerType?: string;
    _lmFocusOnSpawn?: boolean;
    _lmFocusWait?: number;
    _lmWantFocusAt?: number;
    _lmFocusClaimed?: boolean;
    _lmAutoRespTimer?: number | null;
    _lmAutoRespFor?: unknown;
    _lmAutoRespGen?: unknown;
    _lmRespKind?: string;
    _lmDeadIdle?: boolean;
    _lmIdleReq?: boolean;
    _lmHasSpawned?: boolean;
    _lmLife?: number;
    _lmTQShut?: unknown;
    _lmFeedOk(): boolean;
    ghostCells: unknown[];
    GhostFix?: () => void;
    leaderboard: Array<{ id: unknown; wireId?: unknown; hasWireId?: boolean; nick?: string; isFriend?: boolean; [k: string]: unknown }>;
    friends: number;
    playerPosition: number;
    _lmGhostTime?: unknown;
    _lmDecodeErrors?: number;
    _lmDecodeWarnAt?: number;
    integrity?: boolean;
    connectionOpened?: boolean;
    accessTokenSent?: boolean;
    viewX: number;
    viewY: number;
    scale: number;
    time: number;
    ws?: string;
    tokens: string[];
    nicks: number;
    out: number;
    playerNick?: string | null;
    nick?: string;
    onmessage?: (m: Record<string, unknown>) => void;
    _lmSpectStop(a: string, b: string, c: string): void;
    _lmRefusePending(): void;
    _lmRefuseTimer?: number | null;
    [k: string]: unknown;
}
interface SocketMock {
    url: string;
    readyState: number;
    OPEN: number;
    CONNECTING: number;
    sent: number;
    closed?: boolean;
    send(d?: unknown): void;
    close(): void;
    onopen?: () => void;
    onclose?: () => void;
    onmessage?: (ev: unknown) => void;
    onerror?: (err?: unknown) => void;
    [k: string]: unknown;
}
interface TimerRec {
    fn: () => void;
    ms: number;
    repeat?: boolean;
}
interface WinMock {
    spects: SpectMock[];
    fullSpectator: boolean;
    ingameSpectator: boolean;
    proLicenceUID: string | null;
    clanTagLc: string;
    toasts?: number;
    warnings?: number;
    multiboxPlayerEnabled?: number | null;
    addBox?: () => SpectMock | null;
    [k: string]: unknown;
}
interface EnvAppMock {
    setShowIngameSpectator(): void;
    setShowFullSpectator(): void;
    setIngameSpectator(): void;
    setFullSpectator(): void;
    multiboxchange(): boolean | void;
    multiboxback(): void;
    changeSpectatorMode(): void;
    _lmMbAsk(): boolean | void;
    _lmMbFocus(sp?: SpectMock | null): void;
    mbAddPlayer(): SpectMock | null;
    mbEnable(): SpectMock | null;
    mbRemovePlayer(slot?: number): void;
    spectatorFollow?: boolean;
    hideMenu?: () => void;
    cacheCustomSkin?: () => void;
    mbSlots: number[];
    [k: string]: unknown;
}
interface EnvLmMock {
    number: number;
    integrity: boolean;
    mapOffsetFixed: boolean;
    _lmFullMapCrowd: boolean | undefined;
    _connectSeq: number;
    _lmLbSeq: number;
    play?: boolean;
    multiBoxPlayerExists?: boolean;
    isSocketOpen(): boolean;
    _lmConnIs(k: string): boolean;
    addSpect(): void;
    _lmSpawnEndsSpectate(): void;
    sendNick(nick?: string): void;
    flushSpecsData(): void;
    _lmFullMapCrowdCheck(): void;
    _lmMbStop(): number;
    _lmSpecReconcile(): void;
    _isWorldSpectating?: boolean;
    _lmLastWorldUpdate?: number;
    _lmSpecRetryAt?: number;
    _lmSpecRetryFailures?: number;
    _worldSpecPanX?: number;
    gameMode?: string;
    indexedCells: Record<string, Record<string, unknown>>;
    isFreeSpectate?: boolean;
    isSpectateEnabled?: boolean;
    leaderboard?: Array<Record<string, unknown>>;
    playerCells?: unknown[];
    serverType?: string;
    clientVersionString?: string;
    battleRoyale?: unknown;
    vnr?: number;
    ws?: string;
    [k: string]: unknown;
}
interface EnvHandle {
    ctx: vm.Context & {
        window: WinMock;
        ogario: { play: boolean };
        application: EnvAppMock;
        LM: EnvLmMock;
        legendmod?: EnvLmMock;
        spects: SpectMock[];
        addUnit: () => SpectMock;
        addSpectator: () => number;
        lmMbPlayers: Parameters<typeof LC.attach>[0]['lmMbPlayers'];
        [k: string]: unknown;
    };
    win: WinMock;
    created: SpectMock[];
    app: EnvAppMock;
    LM: EnvLmMock;
}

function env(o?: { premium?: boolean; playing?: boolean; quiet?: boolean; nick?: string }): EnvHandle {
    o = o || {};
    const created: SpectMock[] = [];
    const win: WinMock = { spects: [], fullSpectator: false, ingameSpectator: false, proLicenceUID: o.premium === false ? null : 'test', clanTagLc: 'ZZX' };
    let nextNumber = 1;
    function Spect(this: SpectMock, opts?: { player?: boolean; tile?: number | null }) {
        this.number = nextNumber++;
        this.player = !!(opts && opts.player);
        this.tile = opts && opts.tile != null ? opts.tile : null;
        this.closed = false;
        created.push(this);
    }
    Spect.prototype.closeConnection = function (this: SpectMock) { this.closed = true; };
    const SpectCtor = Spect as unknown as new (opts?: { player?: boolean; tile?: number | null }) => SpectMock;
    const ctx: Record<string, unknown> = {
        window: win, console,
        $: (sel: string) => ({ val: () => (sel === '#nick' ? 'player' : ''), show() { return this; }, hide() { return this; } }),
        addSpectator: () => win.spects.push(new SpectCtor()),
        /* spect.js: a plan of 3 tiles here, addFullSpectator(i) opens tile i */
        lmFullMapTilePlan: () => ({ tiles: [0, 1, 2].map((index) => ({ index })) }),
        addFullSpectator: (i: number) => { const sp = new SpectCtor({ tile: i }); win.spects.push(sp); return sp; },
        toastr: { error() { win.toasts = (win.toasts || 0) + 1; }, warning() { win.warnings = (win.warnings || 0) + 1; } }, lmT: (k: string) => k, _lmG1e: (s: unknown) => String(s == null ? '' : s),
        ogario: { play: !!o.playing },
        /* the page-level setter of the controlled multibox unit (ogario.v4.js lmSetMbUnit) */
        lmSetMbUnit: (u: number | string) => { win.multiboxPlayerEnabled = +u || null; }
    };
    if (o.quiet) ctx.console = { log() { }, warn() { }, error: console.error };
    const vmCtx = vm.createContext(ctx) as EnvHandle['ctx'];
    if (events) vm.runInContext(events, vmCtx);
    /* _lmFullMapCrowd false: a leaderboard of few players arrived (_lmFullMapCrowdCheck) */
    vm.runInContext('var LM = window.legendmod = { integrity: true, mapOffsetFixed: true, _lmFullMapCrowd: false, _connectSeq: 1, _lmLbSeq: 1, isSocketOpen() { return true; }, _lmConnIs(k) { return k === "live"; },' + lmMethods.map((m) => m[1]).join(',\n') + ',\n' + (o.nick || sendNick) + '\n};' +
        'var application = window.application = {' + appMethods.map((m) => m[1]).join(',\n') + '};', vmCtx);
    /* the global spects of the page is window.spects (top-level var in a classic script) */
    Object.defineProperty(vmCtx, 'spects', { get: () => win.spects, set: (v: SpectMock[]) => { win.spects = v; } });
    vmCtx.addUnit = () => { const u = new SpectCtor({ player: true }); win.spects.push(u); return u; };
    return { ctx: vmCtx, win, created, app: vmCtx.application, LM: vmCtx.LM };
}
const spectators = (win: WinMock): SpectMock[] => win.spects.filter((s) => !s.player);
/* the server made the player's first cell (opcode 32 and the other servers' own cell): play on, then
 * _lmSpawnEndsSpectate, as the handlers do (ogario is the protocol object LM on the page) */
const spawned = (e: EnvHandle): void => { e.ctx.ogario.play = true; e.LM.play = true; e.LM._lmSpawnEndsSpectate(); };

/* 1. plain toggle: on opens one spectator socket, off closes it */
{
    const e = env();
    e.app.setShowIngameSpectator();
    check('toggle on: one in-game spectator socket', e.win.ingameSpectator === true && spectators(e.win).length === 1);
    const sp = spectators(e.win)[0];
    e.app.setShowIngameSpectator();
    check('toggle off: spectator closed and removed', e.win.ingameSpectator === false && sp.closed && e.win.spects.length === 0);
    e.app.setShowIngameSpectator();
    check('toggle on again: a new spectator', spectators(e.win).length === 1 && e.created.length === 2);
}
/* 2. a multibox unit is open: the spectator must still start, and toggling it off keeps the unit */
{
    const e = env();
    const unit = e.ctx.addUnit();
    e.app.setShowIngameSpectator();
    check('multibox unit open: in-game spectator still starts', spectators(e.win).length === 1, e.win.spects.length);
    e.app.setShowIngameSpectator();
    check('toggle off with a unit: unit kept open, spectator closed', e.win.spects.length === 1 && e.win.spects[0] === unit && !unit.closed);
    e.app.setIngameSpectator();
    check('top bar button: spectator starts beside the unit', spectators(e.win).length === 1 && e.win.spects.includes(unit));
}
/* 3. spawning (Play) ends the spectator: socket closed with the flag, the next toggle starts it again */
for (const withUnit of [false, true]) {
    const e = env();
    const unit = withUnit ? e.ctx.addUnit() : null;
    e.app.setShowIngameSpectator();
    const sp = spectators(e.win)[0];
    const tag = withUnit ? ' (multibox unit open)' : '';
    e.LM.sendNick('me');
    check('spawn only requested: the spectator and its flag stay (nothing closes before the player is in)' + tag, e.win.ingameSpectator === true && !sp.closed && spectators(e.win).length === 1);
    spawned(e);
    check('spawn: flag cleared, mode off', e.win.ingameSpectator === false && e.win.lmSpecMode === 'off');
    check('spawn: spectator socket closed (no hidden socket left open)' + tag, !!sp && sp.closed && spectators(e.win).length === 0);
    if (unit) check('spawn: multibox unit kept', e.win.spects.length === 1 && e.win.spects[0] === unit && !unit.closed);
    e.app.setShowIngameSpectator();
    check('first toggle after spawn starts the spectator' + tag, e.win.ingameSpectator === true && spectators(e.win).length === 1 && !spectators(e.win)[0].closed);
}
/* 4. Play while alive only resumes the game: the spectator and its flag stay */
{
    const e = env({ playing: true });
    e.app.setShowIngameSpectator();
    const sp = spectators(e.win)[0];
    e.LM.sendNick('me');
    check('resume while alive keeps the spectator and its flag', e.win.ingameSpectator === true && !sp.closed && spectators(e.win).length === 1);
}
/* 5. the modes are exclusive: the other mode's key switches to it (closing only the other role's
 * sockets), and a spawn keeps Full Map: the same tiles stay open (owner: play with or without it) */
{
    const e = env();
    e.app.setShowFullSpectator();
    check('full spectator opens its sockets', e.win.fullSpectator === true && spectators(e.win).length === 3);
    const tiles = spectators(e.win);
    e.app.setShowIngameSpectator();
    check('in-game key while Full Map runs: switches (tiles closed, one in-game spectator, only its flag on)', e.win.lmSpecMode === 'ingame' && e.win.ingameSpectator === true &&
        e.win.fullSpectator === false && tiles.every((t) => t.closed) && spectators(e.win).length === 1 && spectators(e.win)[0].tile === null);
    const ing = spectators(e.win)[0];
    e.app.setFullSpectator();
    check('Full Map button while in-game runs: switches back (in-game closed, 3 tiles)', e.win.lmSpecMode === 'full' && ing.closed && spectators(e.win).length === 3 &&
        spectators(e.win).every((t) => t.tile != null && !t.closed));
    const grid = spectators(e.win);
    e.LM.sendNick('me'); spawned(e);
    check('spawn keeps Full Map: the same 3 tiles open, mode and flag on, nothing opened again', e.win.fullSpectator === true && e.win.lmSpecMode === 'full' &&
        spectators(e.win).length === 3 && spectators(e.win).every((t, i) => t === grid[i] && !t.closed) && e.created.length === 7, e.created.length);
    e.LM.addSpect();
    check('the border packets after the spawn add nothing', spectators(e.win).length === 3 && e.created.length === 7);
}
/* 5b. Full Map while playing: turned on while alive it opens its tiles, off closes only them; the
 * player (play, focus, a multibox unit) is not touched */
for (const withUnit of [false, true]) {
    const e = env({ playing: true });
    e.LM.play = true;
    const unit = withUnit ? e.ctx.addUnit() : null;
    if (unit) e.win.multiboxPlayerEnabled = unit.number;
    const tag = withUnit ? ' (multibox unit open)' : '';
    e.app.setShowFullSpectator();
    check('Full Map on while alive: 3 tiles open' + tag, e.win.lmSpecMode === 'full' && spectators(e.win).length === 3 && !e.win.toasts);
    const grid = spectators(e.win);
    e.app.setFullSpectator();
    check('Full Map off while alive: its tiles closed, still playing, focus and unit kept' + tag, e.win.lmSpecMode === 'off' && grid.every((t) => t.closed) &&
        spectators(e.win).length === 0 && e.ctx.ogario.play === true && e.LM.play === true && (!unit || (e.win.spects[0] === unit && !unit.closed && e.win.multiboxPlayerEnabled === unit.number)));
    e.app.setShowFullSpectator();
    e.LM.sendNick('me');
    check('Play while alive with Full Map on (resume): the tiles stay' + tag, spectators(e.win).length === 3 && spectators(e.win).every((t) => !t.closed));
}
/* 5c. a spawn that is ignored or never sent (Sigmally before its handshake, Senpa without a socket,
 * whole sendNick) tears nothing down */
{
    const full = block('        sendNick(nick) {');
    for (const [type, extra] of [['sigmally', ''], ['senpa', '_senpaCanSend() { return false; },\n']]) {
        for (const mode of ['ingame', 'full']) {
            const e = env({ nick: extra + full + ',', quiet: true });
            /* the spectators opened before the switch (on Sigmally / Senpa none opens, _lmSpecReconcile) */
            if (mode === 'full') e.app.setShowFullSpectator(); else e.app.setShowIngameSpectator();
            e.LM.serverType = type;
            const before = spectators(e.win);
            e.LM.sendNick('me');
            check(type + ' spawn ignored (' + mode + '): every spectator socket and the mode kept', e.win.lmSpecMode === mode && spectators(e.win).length === before.length &&
                before.length > 0 && before.every((s) => !s.closed) && e.created.length === before.length);
        }
    }
}
/* 6. the premium gate is kept: without it no socket is opened */
{
    const e = env({ premium: false });
    e.app.setShowIngameSpectator();
    check('no premium: no spectator socket', e.win.spects.length === 0);
}

/* 7-9. a multibox unit and an in-game spectator open together (since the unit no longer blocks the
 * spectator): the multibox switch keys (application.multiboxchange / multiboxback) and the
 * spectator's Follow / Free mode (changeSpectatorMode), cut out of ogario.v4.js */
const mbMethods = ['        multiboxchange() {', '        multiboxback() {', '        changeSpectatorMode() {', '        _lmMbStart() {', '        mbSelectAdjacent(dir) {', '        _lmMbFocus(sp) {',
    '        mbEnable() {', '        mbAddPlayer() {', '        mbRemovePlayer(slot) {', '        _lmMbAskFirst() {'].map((m): [string, string] => [m, block(m) || '']);
/* _lmMbStart is new: an older file without it still runs (its multiboxchange does not call it) */
if (!mbMethods[3][1]) mbMethods[3][1] = '_lmMbStart() { }';
/* the one switch of multiboxchange / multiboxback is newer still: an older file runs without it */
if (!mbMethods[4][1]) mbMethods[4][1] = 'mbSelectAdjacent() { }';
if (!mbMethods[5][1]) mbMethods[5][1] = '_lmMbFocus() { }';
if (!mbMethods[6][1]) mbMethods[6][1] = 'mbEnable() { }';
if (!mbMethods[7][1]) mbMethods[7][1] = 'mbAddPlayer() { }';
if (!mbMethods[8][1]) mbMethods[8][1] = 'mbRemovePlayer() { }';
if (!mbMethods[9][1]) mbMethods[9][1] = '_lmMbAskFirst() { return false; }';
if (mbMethods.some((m) => !m[1])) { console.log('FAIL code not found: ' + mbMethods.filter((m) => !m[1]).map((m) => m[0].trim()).join(', ')); process.exit(1); }
function mbEnv(): EnvHandle {
    const e = env();
    const c = e.ctx;
    Object.assign(c, { profiles: [], ogarcopythelb: {}, core: null, play: () => { c.played = ((c.played as number | undefined) || 0) + 1; },
        addBox: () => { const u = c.addUnit(); c.LM.multiBoxPlayerExists = true; return u; } });
    c.window.addBox = c.addBox as () => SpectMock;
    c.legendmod = c.LM;
    vm.runInContext('Object.assign(application, {' + mbMethods.map((m) => m[1]).join(',\n') + '}); application.hideMenu = function () {};' +
        'application.cacheCustomSkin = function () {}; application.mbSlots = [0, 1, 2];', c);
    return e;
}
const addSpectatorOf = (e: EnvHandle, extra?: Record<string, unknown>): SpectMock => { e.ctx.addSpectator(); const s = spectators(e.win).slice(-1)[0]; return Object.assign(s, { staticX: null, isSpectateEnabled: false, isFreeSpectate: false }, extra || {}); };
/* 7. multibox switch with a unit and an in-game spectator: it goes main -> unit -> main, never to the spectator */
{
    const e = mbEnv();
    const unit = e.ctx.addUnit();
    e.LM.play = true;
    unit.active = true; LC.put(e.ctx.lmMbPlayers, unit); unit.respawn = () => { unit.respawned = true; };
    e.LM.multiBoxPlayerExists = true;
    e.app.setShowIngameSpectator();
    const sp = spectators(e.win)[0];
    sp.respawn = () => { sp.respawned = true; };
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) { e.app.multiboxchange(); seen.push(e.win.multiboxPlayerEnabled || 0); }
    check('multibox switch: only the main player and the unit, never the spectator', seen.join(',') === [unit.number, 0, unit.number, 0].join(','), seen.join(','));
    const back: number[] = [];
    for (let i = 0; i < 4; i++) { e.app.multiboxback(); back.push(e.win.multiboxPlayerEnabled || 0); }
    check('multibox switch back: only the main player and the unit, never the spectator', back.join(',') === [unit.number, 0, unit.number, 0].join(','), back.join(','));
    check('the spectator was not told to spawn', !sp.respawned && !sp.closed && e.win.ingameSpectator === true);
}
/* 8. Follow / Free mode reaches the in-game spectator when a unit was opened first */
{
    const e = mbEnv();
    e.ctx.addUnit();
    e.LM.multiBoxPlayerExists = true;
    const sp = addSpectatorOf(e, { isSpectateEnabled: true });
    sp.sendFreeSpectate = () => { sp.isFreeSpectate = !sp.isFreeSpectate; sp.freeCalls = (sp.freeCalls || 0) + 1; };
    e.win.spects[0].sendFreeSpectate = () => { e.win.spects[0].wrong = true; };
    e.app.spectatorFollow = false;
    e.app.changeSpectatorMode();
    check('Follow / Free on: the in-game spectator switches to free spectate', sp.freeCalls === 1 && sp.isFreeSpectate === true, sp.freeCalls);
    e.app.changeSpectatorMode();
    check('Follow / Free off: the in-game spectator leaves free spectate', sp.freeCalls === 2 && sp.isFreeSpectate === false, sp.freeCalls);
    check('the multibox unit is left alone', !e.win.spects[0].wrong);
    /* no spectator open: the first connection (a spectating unit) switches, as before */
    const e2 = mbEnv();
    const u = Object.assign(e2.ctx.addUnit(), { staticX: null, isSpectateEnabled: true, isFreeSpectate: false });
    u.sendFreeSpectate = () => { u.isFreeSpectate = !u.isFreeSpectate; };
    e2.app.spectatorFollow = false;
    e2.app.changeSpectatorMode();
    check('only a spectating unit: it switches to free spectate as before', u.isFreeSpectate === true);
}
/* 8b. no spectator and nothing spectating: the switch does nothing (no throw, the mode is not flipped:
 * a flipped flag made the next press, with a spectator open, do nothing) */
{
    const e = mbEnv();
    e.app.spectatorFollow = false;
    let threw = null;
    try { e.app.changeSpectatorMode(); } catch (err) { threw = err; }
    check('no spectator: no throw and the mode is unchanged', !threw && e.app.spectatorFollow === false, threw);
    const unit = Object.assign(e.ctx.addUnit(), { staticX: null, isSpectateEnabled: false, isFreeSpectate: false });
    unit.sendFreeSpectate = () => { unit.wrong = true; };
    e.app.changeSpectatorMode();
    check('only a playing unit: it is left alone, the mode is unchanged', !unit.wrong && e.app.spectatorFollow === false);
    const sp = addSpectatorOf(e, { isSpectateEnabled: true });
    sp.sendFreeSpectate = () => { sp.isFreeSpectate = !sp.isFreeSpectate; };
    e.app.spectatorFollow = true; /* left on by an earlier spectator */
    e.app.changeSpectatorMode();
    check('a new spectator: the first press switches it to free spectate', sp.isFreeSpectate === true && e.app.spectatorFollow === true);
}
/* 8c. the hotkey (ogario/hotkeysCommand.js): an entry with no default key whose keyDown calls
 * application.changeSpectatorMode() */
{
    const hk = _lmReadSource(_lmResolvePath('ogario/' + ('hotkeysCommand.js'))).replace(/\r\n/g, '\n');
    const re = /\n {4,12}'(hk-[\w-]+)': \{/g;
    const found: Array<[string, string]> = [];
    let m;
    while ((m = re.exec(hk))) {
        const i = m.index + 1;
        let d = 0, body: string | null = null;
        for (let k = hk.indexOf('{', i); k < hk.length; k++) {
            if (hk[k] === '{') d++;
            else if (hk[k] === '}' && !--d) { body = hk.slice(i, k + 1); break; }
        }
        if (body && body.indexOf('changeSpectatorMode') >= 0) found.push([m[1], body]);
    }
    check('one hotkey entry calls changeSpectatorMode', found.length === 1, found.map((f) => f[0]).join(','));
    if (found.length === 1) {
        const calls: string[] = [];
        const c = vm.createContext({ lmT: (k: string) => k, application: { changeSpectatorMode() { calls.push('mode'); } } }) as vm.Context & { application: { changeSpectatorMode(): void } | null };
        const entry = vm.runInContext('({' + found[0][1] + '})', c)[found[0][0]];
        entry.keyDown();
        check('the hotkey has no default key, a label and calls application.changeSpectatorMode()',
            entry.defaultKey === '' && entry.label === 'settings.' + found[0][0] && entry.type === 'normal' && calls.join() === 'mode', found[0][0] + ' ' + JSON.stringify(entry.defaultKey) + ' ' + calls);
        c.application = null;
        let threw: unknown = null;
        try { entry.keyDown(); } catch (err) { threw = err; }
        check('the hotkey without application: no throw', !threw, threw);
    }
}
/* 9. starting multibox ends the in-game spectator: its switch goes off with its socket */
{
    const e = mbEnv();
    e.app.setShowIngameSpectator();
    const sp = spectators(e.win)[0];
    e.app.multiboxchange();
    check('multibox start: spectator socket closed, a unit opened', sp.closed && spectators(e.win).length === 0 && e.win.spects.length === 1 && e.win.spects[0].player);
    check('multibox start: the in-game spectator switch is off with it', e.win.ingameSpectator === false);
    e.app.setShowIngameSpectator();
    check('the first press afterwards starts the spectator again', e.win.ingameSpectator === true && spectators(e.win).length === 1);
}
/* 9a. MB-R29: a multibox start that opens no unit (addBox refused: null, or threw) leaves the session
 * as it was: the in-game spectator keeps its socket and its switch (it was closed before addBox ran) */
for (const how of ['null', 'throw']) {
    const e = mbEnv();
    e.app.setShowIngameSpectator();
    const sp = spectators(e.win)[0];
    e.win.addBox = how === 'null' ? () => null : () => { throw new Error('no socket'); };
    const err = console.error; console.error = () => {};
    let r: unknown;
    try { r = e.app.mbEnable(); } finally { console.error = err; }
    check('9a. MB-R29 multibox start fails (' + how + '): the in-game spectator stays open, its switch on', r === null && !!sp && !sp.closed &&
        spectators(e.win).length === 1 && e.win.ingameSpectator === true && e.win.lmSpecMode === 'ingame', JSON.stringify({ r: !!r, closed: sp && sp.closed, n: spectators(e.win).length, ig: e.win.ingameSpectator, mode: e.win.lmSpecMode }));
}
/* 9b. starting multibox while Full Map runs: the tiles stay (same objects, none closed, Full Map still
 * on) and the focus goes to the unit addBox returned, whatever number it got (here 4: tiles hold 1-3;
 * it was set to 1, a tile), at its first spawn (spect.js beforecalculation, once it has a place on
 * the map): until then the main player stays controlled, the switch key goes to the unit */
{
    const e = mbEnv();
    e.app.setShowFullSpectator();
    const tiles = spectators(e.win);
    e.app.multiboxchange();
    const unit = e.win.spects.filter((s) => s.player)[0];
    check('9b. multibox start with Full Map on: the 3 tiles kept open, Full Map still on', tiles.length === 3 && tiles.every((t) => !t.closed && e.win.spects.includes(t)) &&
        e.win.lmSpecMode === 'full' && e.win.fullSpectator === true);
    check('    ... one unit added, numbered 4 (not 1, a tile); the main player controlled until its first spawn', !!unit && unit.number === 4 && !e.win.multiboxPlayerEnabled && e.ctx.played === 1,
        unit && unit.number + ' / ' + e.win.multiboxPlayerEnabled);
    if (unit) { e.LM.play = true; unit.active = true; LC.put(e.ctx.lmMbPlayers, unit); }
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) { e.app.multiboxchange(); seen.push(e.win.multiboxPlayerEnabled || 0); }
    check('    ... the switch goes unit / main only, never to a tile, no second unit', seen.join() === [4, 0, 4, 0].join() && e.win.spects.filter((s) => s.player).length === 1 &&
        tiles.every((t) => !t.closed), seen.join());
}

/* the frame's hide step test, cut out of ogario.v4.js (lmSrcContributes and what it calls):
 * lmFullMapHealth counts "contributing" with it (an older file without it: contributing null) */
const contribSrc = [/var LM_MB_STALL_MS = \d+;/, /var LM_SRC_STALE_MS = \d+;/].map((re) => (src.match(re) || [''])[0])
    .concat(['function lmSrcMainFresh(', 'function lmSrcStale(', 'function lmSrcFeeds(', 'function _lmMbStalled(', 'function lmSrcContributes('].map((m) => block(m) || '')).join('\n');
/* the packet cipher and send helper Spect calls (runtime-globals.js, DUP-03 / JS-C04) */
const cipherSrc = ['function lmShiftKey(', 'function lmShiftMessage(', 'function lmSendViewBytes(', 'function lmSendCipherSequence(', 'function lmApplyMassThresholds(', 'function lmFullMapStatus(', 'function lmWorldDom('].map((m) => block(m) || '').join('\n');
type LcMbPlayersMock = Parameters<typeof LC.put>[0];
/* the real ogario/spect.js under the core toggles: sockets and timers are counted */
interface RealCtxMock extends vm.Context {
    window: RealCtxMock;
    nick: string;
    clantag: string;
    vis: Record<string, boolean>;
    spects: SpectMock[];
    /* spect/net-tick.js, part of the real spect.js unit */
    lmNetTick: { size(): number; remove(id: number | null | undefined): void };
    fullSpectator?: boolean;
    ingameSpectator?: boolean;
    toasts?: number;
    warnings: string[];
    menuShown?: number;
    multiboxPlayerEnabled?: number | null;
    played: number;
    defaultmapsettings: Record<string, unknown>;
    profiles: Array<Record<string, unknown>>;
    application: EnvAppMock & Record<string, unknown>;
    legendmod: EnvLmMock & Record<string, unknown>;
    LM: EnvLmMock & Record<string, unknown>;
    addBox: () => SpectMock | null;
    setInterval: (fn: () => void, ms: number) => number;
    setTimeout: (fn: () => void, ms: number) => number;
    clearInterval: (id: number) => void;
    clearTimeout: (id: number) => void;
    createLegendWebSocket: (url: string) => SocketMock;
    lmSpecMode?: string;
    proLicenceUID?: string | null;
    lmFullMapHealth: () => { planned: number; live: number; moving: number; calibrating: number; refused: number; captcha: number; failed: number; stalled: number; connecting: number; covering: number; missing: number; crowd: boolean; reason: string; group: { age: number; eligible: number; silent: number; correlated: boolean; delayMs: number; holdMs: number; [k: string]: unknown }; perTile: Array<{ tile: number; number?: number; state?: string; reason?: string; connected?: boolean; calibrated?: boolean; covers?: boolean; contributes?: boolean; worldAge?: number; [k: string]: unknown }>; [k: string]: unknown };
    lmFullMapRetry: () => number;
    lmSrcContributes: (s: unknown, now?: number) => boolean;
    lmSrcFeeds: (s: unknown, now?: number) => boolean;
    _lmMbStalled: (s: unknown, now?: number) => boolean;
    addSpectator: () => void;
    addFullSpectator: (i: number) => SpectMock;
    lmSetMbUnit: (u: number | string | null) => void;
    getActiveSpect: (n: number) => SpectMock | null;
    lmMultiboxControlledPlayer: () => number;
    lmActiveUnit: () => { index: number; number: number; [k: string]: unknown } | null;
    lmMbPlayers: LcMbPlayersMock & { selectPlayer: (u: SpectMock, src: string) => void; get: (slot: number) => SpectMock | undefined; release: (slot: number, epoch: number) => void; count: () => number; isCurrent: (u: SpectMock) => boolean; tokenSlot: number; reserved: boolean[]; slots: Array<SpectMock | null>; _busy?: boolean; ST: Record<string, number>; stateNames: string[]; stateName: (u: SpectMock) => string; stateDrift: () => number; checkInvariants: () => number; invNames: string[]; invFirst: number; illegalSteps: number; illegalLast: string; unitTo: (u: SpectMock, st: number, why: string) => boolean; unitCan: (u: SpectMock, act: string, st: number) => boolean; unitState: (u: SpectMock) => number; [k: string]: unknown };
    agarCaptcha: { requestCaptchaV3: (act: string, cb: (tok: string) => void) => void; requestCaptcha: () => void; [k: string]: unknown };
    document?: { getElementById: (id: string) => unknown; [k: string]: unknown };
    grecaptchaV3?: Record<string, unknown>;
    Date: DateConstructor;
    performance?: { now: () => number };
    MessageChannel?: new () => unknown;
    clientProfiler?: Record<string, unknown>;
    lmObsTrack?: (s: unknown, n: number) => void;
    lmObsUntrack?: (s: unknown) => void;
    master: { context?: string | null; accessTokenFB?: string | null; accessTokenFBAt?: number; accessTokenGPlus?: string | null; facebookLogin?: () => void; [k: string]: unknown };
    FB: { login?: () => void; [k: string]: unknown };
    /* master-oauth.js sets it once its Facebook SDK is ready (the ready check of getTheOppositeSocialToken) */
    facebookRelogin?: (() => boolean) | undefined;
    MultiPending?: SpectMock | null;
    MultiTokenReady: (u: unknown, ok?: boolean) => void;
    popups: number;
    decodeMobileData: (b: Uint8Array) => unknown;
    decodeCompressedMobileData: (b: Uint8Array) => Promise<unknown>;
    lmCounters?: { n: Record<string, number>; inc: (k: string) => void };
    lmProtocolAudit?: Record<string, unknown>;
    _lmProtocolAuditEnabled?: boolean;
    console: { log: (...a: unknown[]) => void; warn: (...a: unknown[]) => void; error: (...a: unknown[]) => void };
    buffer: { Buffer: new (ab: ArrayBuffer) => Buffer };
    lmMbLoginReq: (p: string) => { id: number; unit: SpectMock; provider: string; [k: string]: unknown } | null;
    lmMbLoginCancelled: (req?: unknown) => boolean;
    lmMbLoginDone: (req?: unknown) => boolean;
    lmMbAutoFocusOk: (u: SpectMock) => boolean;
    lmMbStatus: (u: Parameters<typeof LC.put>[1], full?: boolean) => string;
    lmMbPendingUnit?: () => SpectMock | null;
    lmMbRemoveUnit?: (u: SpectMock, reason: string) => boolean;
    _lmMbLenient?: boolean;
    _lmMbDeathMenuAt?: number;
    _lmIsRoomUrl: (u: string) => boolean;
    LMPractice: { on: boolean; [k: string]: unknown };
    _lmEvReplayOn?: boolean;
    captchas?: number;
    LMEvents: { on: (ev: string, fn: (...a: unknown[]) => void) => void; [k: string]: unknown };
    play?: () => void;
    [k: string]: unknown;
}
function realEnv(): {
    ctx: RealCtxMock;
    sockets: SocketMock[];
    timers: Map<number, TimerRec>;
    app: EnvAppMock & Record<string, unknown>;
    LM: EnvLmMock & Record<string, unknown>;
    open: () => number;
    fullOf: () => SpectMock[];
    handshake: (s: SpectMock, i: number) => void;
} {
    const spectSrc = _lmReadSource(_lmResolvePath('ogario/' + ('spect.js')));
    const sockets: SocketMock[] = [], timers = new Map<number, TimerRec>();
    let timerId = 0;
    const ctx: Record<string, unknown> = {
        console: { log() { }, warn() { }, error: console.error }, Date, Math, Number, Object, JSON, Set, Map, Array, DataView, ArrayBuffer, Uint8Array, String, parseInt,
        setInterval: (fn: () => void, ms: number) => { timers.set(++timerId, { fn, ms, repeat: true }); return timerId; },
        setTimeout: (fn: () => void, ms: number) => { timers.set(++timerId, { fn, ms }); return timerId; },
        clearInterval: (id: number) => { timers.delete(id); }, clearTimeout: (id: number) => { timers.delete(id); },
        toastr: { error() { vmCtx.toasts = (vmCtx.toasts || 0) + 1; }, warning(t: string) { (vmCtx.warnings = vmCtx.warnings || []).push(t); } }, lmT: (k: string) => k, _lmG1e: (s: unknown) => String(s == null ? '' : s), Premadeletter123: 'LM',
        /* the nick and clan tag fields (ctx.nick / ctx.clantag) and the buttons' visibility (ctx.vis) */
        $: (sel: string) => ({ val: () => (sel === '#nick' ? vmCtx.nick : sel === '#clantag' ? vmCtx.clantag : ''),
            show() { vmCtx.vis[sel] = true; return this; }, hide() { vmCtx.vis[sel] = false; return this; } }),
        nick: 'player', clantag: '', vis: {},
        lmSetMbUnit: (u: number | string) => { vmCtx.multiboxPlayerEnabled = +u || null; },
        WebSocket: { CONNECTING: 0, OPEN: 1 },
        defaultmapsettings: {}, profiles: [], master: { clientVersion: 1, protocolVersion: 1 },
        application: { mbSlots: [0, 1, 2], writeUint32() { }, showMenu() { vmCtx.menuShown = (vmCtx.menuShown || 0) + 1; } },
        proLicenceUID: 'test', clanTagLc: 'ZZX'
    };
    ctx.window = ctx;
    ctx.createLegendWebSocket = (url: string): SocketMock => {
        const s: SocketMock = { url, readyState: 0, OPEN: 1, CONNECTING: 0, sent: 0, send() { this.sent++; }, close() { this.readyState = 3; this.closed = true; } };
        sockets.push(s);
        return s;
    };
    const vmCtx = vm.createContext(ctx) as RealCtxMock;
    if (events) vm.runInContext(events, vmCtx);
    vm.runInContext('var legendmod = window.legendmod = { ws: "wss://test", integrity: true, mapOffsetFixed: true, _lmFullMapCrowd: false, _connectSeq: 1, _lmLbSeq: 1, isSocketOpen() { return true; }, _lmConnIs(k) { return k === "live"; }, mapMinX: -7071, mapMinY: -7071, mapMaxX: 7071, mapMaxY: 7071,' +
        ' mapOffsetX: 0, mapOffsetY: 0, vector: null, vnr: 0, playerCellsMulti: [], indexedCells: {}, cells: [], foodMulti: [], play: false,' +
        lmMethods.map((m) => m[1]).join(',\n') + ',\n' + sendNick + '}; var LM = legendmod; var ogario = legendmod;' +
        'var application = Object.assign(window.application, {' + appMethods.map((m) => m[1]).join(',\n') + '});', vmCtx);
    vm.runInContext(contribSrc, vmCtx);
    vm.runInContext(cipherSrc, vmCtx);
    /* the byte readers spect.js calls (protocols/opcode-readers.js, ARCH-A13) */
    vm.runInContext(sourcePaths.readOpcodeReaders(), vmCtx);
    vm.runInContext(spectSrc, vmCtx);
    const app = vmCtx.application, LM = vmCtx.legendmod;
    const open = (): number => sockets.filter((s) => !s.closed).length;
    const fullOf = (): SpectMock[] => vmCtx.spects.filter((s) => !s.player);
    /* the socket handshake as far as the tile sender: open, keys, opcode 242 (spectate, tile sender, free spectate), border */
    const handshake = (s: SpectMock, i: number): void => {
        s.socket!.readyState = 1; s.socket!.onopen!();
        s.protocolKey = 5; s.clientKey = 7;
        s.pingInterval = vmCtx.setInterval(() => s.sendPing!(), 3000);
        s.sendSpectate!(); s.startStaticPositionController!(); s.sendFreeSpectate!();
        s.mapOffsetFixed = true; s.mapOffsetX = 300 * i; s.mapOffsetY = -200 * i;
    };
    vm.runInContext((src.match(/var LM_UNIT_ID_STEP = \d+;/) || [''])[0] + '\n' + block('function lmUnitCellId('), vmCtx);
    return { ctx: vmCtx, sockets, timers, app, LM, open, fullOf, handshake };
}
/* 10. Full Map with the real ogario/spect.js (Spect, addFullSpectator, addBox) under the same core
 * toggles: sockets and timers are counted. Toggled on and off repeatedly: never more than one
 * grid of sockets, none and no timer left after off (also with a reconnect pending), the main
 * border packets calling LM.addSpect again add nothing, nothing opens before the border is fixed,
 * and a multibox unit keeps its socket through every Full Map toggle. */
{
    const { ctx, sockets, timers, app, LM, open, fullOf, handshake } = realEnv();
    let grid = 0;
    for (let round = 0; round < 4; round++) {
        app.setShowFullSpectator();
        const sp = fullOf();
        if (!round) grid = sp.length;
        sp.forEach(handshake);
        LM.addSpect(); LM.addSpect(); /* the next main border packets */
        if (round === 1) { const ds = sp[3].socket; ds.readyState = 3; ds.closed = true; ds.onclose!(); } /* a server-dropped spectator: reconnect pending */
        /* the tile senders (_lmTileTick): entries of the one shared 40 ms run (net-tick.js, PERF-09),
         * each runs once in three runs (120 ms) */
        const tick = [...timers.values()].filter((t) => t.ms === 40 && t.repeat);
        for (let k = 0; k < 3; k++) tick.forEach((t) => t.fn());
        if (round === 0) {
            check('Full Map on: 15 spectators, one socket each', grid === 15 && open() === 15 && sockets.length === 15, grid + ' / ' + open());
            check('the border packets afterwards add no second grid', fullOf().length === 15 && open() === 15);
            check('each tile sender sent its target once its border was known, the 15 of them in the one shared run', sp.every((s) => s.socket.sent >= 4) && tick.length === 1 &&
                ctx.lmNetTick.size() === 15, tick.length + ' ' + ctx.lmNetTick.size());
        }
        if (round === 1) check('a dropped spectator has its reconnect timer', [...timers.values()].some((t) => t.ms === 1000 && !t.repeat));
        app.setShowFullSpectator();
        check('Full Map off (round ' + (round + 1) + '): no socket and no timer left', ctx.fullSpectator === false && open() === 0 && timers.size === 0 && ctx.spects.length === 0,
            open() + ' sockets, ' + timers.size + ' timers, ' + ctx.spects.length + ' spects');
    }
    check('4 rounds opened 4 grids, no more', sockets.length === 4 * 15, sockets.length); /* the reconnect of round 2 never ran */
    /* not before the main border is fixed: the grid waits for it */
    LM.mapOffsetFixed = false;
    app.setShowFullSpectator();
    check('provisional border: nothing opens yet, the switch stays on', ctx.fullSpectator === true && ctx.spects.length === 0 && !ctx.toasts);
    LM.mapOffsetFixed = true; LM.addSpect();
    check('border fixed: the next border packet opens the grid', fullOf().length === 15);
    app.setShowFullSpectator();
    /* Full Map and a multibox unit together */
    const before = sockets.length;
    ctx.addBox();
    const unit = ctx.spects[0];
    unit.socket.readyState = 1;
    unit.sendCursor();
    const unitTimer = unit.positionController;
    for (let i = 0; i < 2; i++) {
        app.setShowFullSpectator();
        check('multibox unit open: Full Map still opens its 15 spectators (' + (i + 1) + ')', fullOf().length === 15 && ctx.spects.includes(unit));
        app.setShowFullSpectator();
        check('Full Map off: the unit keeps its socket and its cursor in the shared run (' + (i + 1) + ')', ctx.spects.length === 1 && ctx.spects[0] === unit && !unit.socket.closed &&
            unitTimer != null && unit.positionController === unitTimer && ctx.lmNetTick.size() === 1 && open() === 1, open());
    }
    check('unit + 2 grids opened, no more', sockets.length === before + 1 + 30, sockets.length - before);
    /* not agar.io: refused with the message, the switch goes off */
    LM.integrity = false;
    unit.clearAsyncState(); /* its cursor leaves the shared run with it */
    ctx.spects.length = 0;
    app.setShowFullSpectator();
    check('private server: no spectator, message shown, switch off', ctx.spects.length === 0 && ctx.toasts === 1 && ctx.fullSpectator === false);
    /* the follow / free camera switch on a real in-game spectator: free spectate starts its cursor
     * timer, the second press stops it; closed again, the switch does nothing */
    LM.integrity = true;
    ctx.ogario = ctx.ogario || {};
    vm.runInContext('Object.assign(application, {' + mbMethods[2][1] + '});', ctx);
    app.spectatorFollow = false;
    app.setShowIngameSpectator();
    const isp = ctx.spects.filter((s) => !s.player)[0];
    check('in-game spectator open (real spect.js)', ctx.ingameSpectator === true && !!isp && isp.staticX == null);
    if (isp) {
        isp.socket.readyState = 1; isp.socket.onopen!(); isp.protocolKey = 5; isp.clientKey = 7;
        isp.sendSpectate();
        const sentBefore = isp.socket.sent;
        app.changeSpectatorMode();
        /* its cursor: an entry of the shared 40 ms run (net-tick.js), the run's one timer */
        const netRun = () => [...timers.values()].filter((t) => t.ms === 40 && t.repeat).length;
        const cursor = isp.positionController != null && ctx.lmNetTick.size() === 1 && netRun() === 1;
        check('switch: free spectate with its cursor timer', isp.isFreeSpectate === true && cursor && (app.spectatorFollow as boolean) === true && isp.socket.sent > sentBefore,
            isp.isFreeSpectate + ' ' + cursor);
        app.changeSpectatorMode();
        check('switch again: back to following, cursor timer stopped', isp.isFreeSpectate === false && isp.positionController == null && ctx.lmNetTick.size() === 0 && netRun() === 0 && app.spectatorFollow === false);
        /* MB-H2: its socket renewed (dropped, the reconnect's hello 242): the mode switched to
         * stays (flushCellsData cleared free spectate and the new socket followed the leader) */
        const renew = () => {
            const s = isp.socket; s.readyState = 3; s.closed = true; s.onclose!();
            const rt = isp.reconnectTimer != null ? timers.get(isp.reconnectTimer) : undefined;
            if (rt) { timers.delete(isp.reconnectTimer!); rt.fn(); }
            if (!isp.socket) return;
            isp.socket.readyState = 1; isp.socket.onopen!(); isp.protocolKey = 5; isp.clientKey = 7;
            isp.handleMessage(new DataView(Uint8Array.of(242, 0, 0, 0, 0).buffer));
        };
        app.changeSpectatorMode(); renew();
        const freeTimer = isp.positionController != null && ctx.lmNetTick.size() === 1 && netRun() === 1;
        check('MB-H2 free spectate, socket renewed: the new socket\'s hello sends free spectate again, its cursor timer runs', isp.isFreeSpectate === true && isp.isSpectateEnabled === true &&
            freeTimer && !!isp.socket && isp.socket.sent >= 2, isp.isFreeSpectate + ' ' + freeTimer);
        const sentHello = isp.socket.sent;
        isp.handleMessage(new DataView(Uint8Array.of(242, 0, 0, 0, 0).buffer));
        check('    ... a repeated hello: free spectate again (2 more packets: spectate, free spectate)', isp.isFreeSpectate === true && isp.socket.sent === sentHello + 2, isp.socket.sent - sentHello);
        app.changeSpectatorMode(); renew();
        check('    ... switched back to following, socket renewed: it follows (no free spectate, no cursor timer)', isp.isFreeSpectate === false && isp.isSpectateEnabled === true && isp.positionController == null);
        app.setShowIngameSpectator();
        check('in-game spectator closed', ctx.ingameSpectator === false && ctx.spects.length === 0);
        const t1 = timers.size;
        let threw = null;
        try { app.changeSpectatorMode(); } catch (err) { threw = err; }
        check('no spectator: the switch does nothing and does not throw', !threw && app.spectatorFollow === false && timers.size === t1, threw);
    }
}

/* 11. spectator modes and the Full Map tile lifecycle, with the real ogario/spect.js, each without
 * and with a live multibox unit: the modes are exclusive (one LM._lmSpecSetMode), a mode change closes
 * only the other role's spectators and never a unit nor the main spectate state, LM._lmSpecReconcile
 * opens only the missing tiles, a tile that gave up / was refused (114) / got a captcha (85) keeps its
 * slot with its state (lmFullMapHealth), lmFullMapRetry reconnects only the failed ones on the same
 * objects, opcode 18 keeps a spectator spectating and makes its coverage wait, and a replay or
 * Practice (no integrity) keeps Full Map on quietly */
for (const withUnit of [false, true]) {
    const tag = withUnit ? ' (with a live unit)' : ' (no unit)';
    /* every scene of this section, for the tile state table check (35) at its end */
    type Env11 = ReturnType<typeof realEnv> & {
        rec: ReturnType<typeof LC.attach>;
        unit: SpectMock | null;
        tiles: () => SpectMock[];
        ingame: () => SpectMock[];
        unitOk: () => boolean;
        live: (s: SpectMock, now: number) => void;
        drop: (s: SpectMock) => void;
        op: (code: number) => DataView;
    };
    const envs: Env11[] = [];
    const mk = (): Env11 => {
        const base = realEnv();
        /* AUTH-1: the tile and unit steps of every scene, for the coverage of section 36 */
        const rec = LC.attach(base.ctx);
        let unit: SpectMock | null = null;
        if (withUnit) {
            base.ctx.addBox(); unit = base.ctx.spects[0]; unit.socket.readyState = 1; unit.active = true; LC.put(base.ctx.lmMbPlayers, unit);
            base.LM.multiBoxPlayerExists = true; base.ctx.multiboxPlayerEnabled = unit.number;
        }
        const tiles = () => base.ctx.spects.filter((s) => !s.player && s.tile != null);
        const ingame = () => base.ctx.spects.filter((s) => !s.player && s.tile == null);
        const unitOk = () => !unit || (base.ctx.spects.includes(unit) && !unit.socket.closed && !unit.closedByUser);
        const live = (s: SpectMock, now: number) => { s._lmOri = 'VERIFIED'; const raw = s._lmTileRaw(now); s.viewX = raw[0]; s.viewY = raw[1]; s.scale = 0.4; s._lmCamAt = now; s.time = s._lmWorldAt = now; };
        const drop = (s: SpectMock) => { s.socket.readyState = 3; s.socket.closed = true; s.socket.onclose!(); };
        const op = (code: number) => new DataView(Uint8Array.of(code).buffer);
        const e: Env11 = Object.assign(base, { rec, unit, tiles, ingame, unitOk, live, drop, op });
        envs.push(e);
        return e;
    };
    /* (1) in-game on, then Full Map on: switches at once (it opened no grid, also after border packets) */
    {
        const e = mk();
        e.app.setShowIngameSpectator();
        const ig = e.ingame()[0];
        e.app.setShowFullSpectator();
        e.LM.addSpect(); e.LM.addSpect();
        check('(1) in-game on, Full Map on: one mode (full), in-game closed, 15 tiles' + tag, e.ctx.lmSpecMode === 'full' && e.ctx.fullSpectator === true && e.ctx.ingameSpectator === false &&
            ig.closedByUser && e.ingame().length === 0 && e.tiles().length === 15 && e.unitOk(), e.tiles().length);
    }
    /* (2) Full Map on, top bar in-game on, then off: in-game off closed the grid while Full Map stayed on */
    {
        const e = mk();
        e.app.setShowFullSpectator();
        const grid = e.tiles();
        e.app.setIngameSpectator();
        check('(2) Full Map on, top bar in-game on: switches (15 tiles closed, one in-game spectator)' + tag, e.ctx.lmSpecMode === 'ingame' && e.ctx.fullSpectator === false &&
            grid.every((t) => t.closedByUser) && e.tiles().length === 0 && e.ingame().length === 1 && e.unitOk());
        e.app.setIngameSpectator();
        check('(3) the active mode pressed again: off, nothing left open, no flag on' + tag, e.ctx.lmSpecMode === 'off' && !e.ctx.fullSpectator && !e.ctx.ingameSpectator &&
            e.ingame().length === 0 && e.tiles().length === 0 && e.open() === (withUnit ? 1 : 0) && e.unitOk(), e.open());
        e.app.setShowFullSpectator(); e.app.setFullSpectator();
        check('(4) hotkey on, top bar button off: the same mode (the button turns it off)' + tag, e.ctx.lmSpecMode === 'off' && e.tiles().length === 0);
    }
    /* (5) Full Map on / off while the main client spectates: its spectate and world pan state stay */
    {
        const e = mk();
        Object.assign(e.LM, { isSpectateEnabled: true, isFreeSpectate: true, _isWorldSpectating: true, _worldSpecPanX: 120, _worldSpecPanY: -40 });
        e.app.setShowFullSpectator(); e.app.setShowFullSpectator();
        check('(5) Full Map on / off while spectating: the main spectate and world pan state kept' + tag, e.LM.isSpectateEnabled && e.LM.isFreeSpectate && e.LM._isWorldSpectating && e.LM._worldSpecPanX === 120 &&
            e.unitOk() && !!e.LM.multiBoxPlayerExists === withUnit, [e.LM.isSpectateEnabled, e.LM._worldSpecPanX, e.LM.multiBoxPlayerExists].join());
    }
    /* (6) every toggle sequence: the unit keeps its socket; (7) no unit left: a stale multiBoxPlayerExists goes */
    {
        const e = mk();
        const seq = ['setShowIngameSpectator', 'setShowFullSpectator', 'setShowIngameSpectator', 'setShowFullSpectator', 'setIngameSpectator', 'setFullSpectator', 'setIngameSpectator', 'setFullSpectator'] as const;
        let lost = '';
        for (const m of seq) { e.app[m](); e.LM.addSpect(); if (!e.unitOk()) { lost = m; break; } }
        check('(6) eight mode changes: the unit keeps its socket, one role at a time' + tag, !lost && e.tiles().length === 15 && e.ingame().length === 0, lost);
        e.app.setFullSpectator();
        if (!withUnit) {
            e.LM.multiBoxPlayerExists = true;
            e.app.setShowIngameSpectator();
            check('(7) a mode change with no unit left clears a stale multiBoxPlayerExists', (e.LM.multiBoxPlayerExists as boolean) === false && e.ingame().length === 1);
        } else check('(7) a mode change with a unit keeps multiBoxPlayerExists', e.LM.multiBoxPlayerExists === true && e.unitOk());
    }
    /* (8) a tile that keeps dropping: failed after 8 reconnects, kept with its reason, its slot not refilled;
     * A1: no fast retry after the 8th, only the slow one (3 min, section 30: it failed for good) */
    {
        const e = mk();
        e.app.setShowFullSpectator();
        e.tiles().forEach(e.handshake);
        const t = e.tiles()[4], before = e.sockets.length;
        let attempts = 0;
        for (let k = 0; k < 12 && t.socket; k++) {
            e.drop(t);
            const rt = t.reconnectTimer != null ? e.timers.get(t.reconnectTimer) : undefined;
            if (!rt || rt.ms > 30000) break;
            e.timers.delete(t.reconnectTimer!); rt.fn(); attempts++;
        }
        const slow = t.reconnectTimer != null ? e.timers.get(t.reconnectTimer) : undefined;
        check('    (8) A1: after the 8th reconnect only the slow retry is pending (3 min)' + tag, !!slow && slow.ms === 180000 && !t.socket, slow && slow.ms);
        e.LM.addSpect(); e.LM.addSpect();
        const h = e.ctx.lmFullMapHealth();
        check('(8) tile dropped repeatedly: failed after 8 reconnects, kept in its slot with the reason, not opened again' + tag, attempts === 8 && t._lmTileState === 'failed' && /8/.test(String(t._lmTileReason || '')) &&
            e.ctx.spects.includes(t) && !t.socket && e.tiles().length === 15 && e.tiles().filter((s) => s.tile === t.tile).length === 1 && e.sockets.length === before + 8 && e.unitOk(), [attempts, t._lmTileState, e.tiles().length].join());
        check('(9) lmFullMapHealth: 15 planned, 1 failed, 14 connecting, the failed tile listed with its reason' + tag, h.planned === 15 && h.failed === 1 && h.connecting === 14 && h.perTile.length === 15 &&
            h.perTile[t.tile!].state === 'failed' && h.perTile[t.tile!].reason === t._lmTileReason, JSON.stringify(Object.assign({}, h, { perTile: h.perTile.length })));
        const n0 = e.sockets.length;
        const n = e.ctx.lmFullMapRetry();
        check('(10) lmFullMapRetry: only the failed tile reconnects, on the same object (one new socket, no new tile)' + tag, n === 1 && e.sockets.length === n0 + 1 && !!t.socket && !t.socket.closed &&
            t._lmTileState === 'connecting' && e.tiles().length === 15 && e.ctx.spects.includes(t) && e.ctx.lmFullMapRetry() === 0, [n, e.sockets.length - n0].join());
        e.app.setShowFullSpectator();
        check('    ... Full Map off: no tile socket, no tile timer, no tile state left' + tag, e.tiles().length === 0 && e.open() === (withUnit ? 1 : 0) && e.ctx.lmFullMapHealth().perTile.length === 0 &&
            [...e.timers.values()].every((x) => x.ms !== 100));
    }
    /* (11) opcode 114 (spectate mode full): refused only if no fresh view follows within LM_TILE_STALE_MS
     * (whether agar.io still serves it is not known); then closed with no retry, kept, one toast for the grid */
    {
        const e = mk();
        e.app.setShowFullSpectator();
        e.tiles().forEach(e.handshake);
        const a = e.tiles()[2], b = e.tiles()[3], c = e.tiles()[4], n0 = e.sockets.length;
        a.handleMessage(e.op(114)); b.handleMessage(e.op(114)); c.handleMessage(e.op(114)); a.handleMessage(e.op(114));
        check('(11) opcode 114: only marked at first (socket open, no toast, one pending check per tile)' + tag, a._lmTileState !== 'refused' && a.isSocketOpen() && !(e.ctx.warnings || []).length &&
            a._lmRefuseTimer != null && e.timers.has(a._lmRefuseTimer) && e.timers.get(a._lmRefuseTimer)!.ms === 3000 && [...e.timers.values()].filter((x) => x.ms === 3000 && !x.repeat).length === 3);
        /* c is served anyway: a fresh camera and world before the check */
        const now = Date.now();
        c._lmCamAt = now; c.time = c._lmWorldAt = now; c.viewX = c.viewY = 0;
        [a, b, c].forEach((s) => { const id = s._lmRefuseTimer!, t = e.timers.get(id)!; e.timers.delete(id); t.fn(); });
        e.LM.addSpect();
        check('    ... no fresh view 3 s later: refused, sockets closed, no reconnect or tile sender, kept in their slots, one toast' + tag, a._lmTileState === 'refused' && b._lmTileState === 'refused' &&
            a.socket === null && b.socket === null && !a.reconnectTimer && !a.staticPositionController && e.tiles().length === 15 && e.sockets.length === n0 &&
            (e.ctx.warnings || []).length === 1 && /spRefused/.test(e.ctx.warnings[0]) && e.ctx.lmFullMapHealth().refused === 2 && e.ctx.lmFullMapRetry() === 0 && e.unitOk(), (e.ctx.warnings || []).join());
        check('    ... a tile served after its 114 (fresh view): the mark cleared, it stays open' + tag, c._lmTileState !== 'refused' && c.isSocketOpen() && !c._lmRefuseTimer && !c.closedByUser);
        const d = e.tiles()[5];
        d.handleMessage(e.op(114));
        const id = d._lmRefuseTimer!;
        e.app.setShowFullSpectator();
        check('    ... Full Map off with a 114 pending: its check goes with the socket' + tag, !e.timers.has(id) && !d._lmRefuseTimer);
    }
    /* (12) opcode 85 (captcha) on a tile: kept (it was spliced out and opened again on the next border packet), no menu, units untouched */
    {
        const e = mk();
        e.app.setShowFullSpectator();
        e.tiles().forEach(e.handshake);
        const t = e.tiles()[7], n0 = e.sockets.length;
        t.handleMessage(e.op(85));
        e.LM.addSpect(); e.LM.addSpect();
        check('(12) opcode 85 on a tile: captcha state, closed, kept in its slot, not reopened, no menu, one toast' + tag, t._lmTileState === 'captcha' && !t.socket && e.ctx.spects.includes(t) &&
            e.tiles().length === 15 && e.sockets.length === n0 && !e.ctx.menuShown && (e.ctx.warnings || []).length === 1 && /spCaptcha/.test(e.ctx.warnings[0]) &&
            e.ctx.lmFullMapRetry() === 0 && e.unitOk() && (!withUnit || e.ctx.multiboxPlayerEnabled === e.unit!.number), [t._lmTileState, e.tiles().length, e.ctx.menuShown].join());
        e.app.setShowFullSpectator(); e.app.setShowFullSpectator();
        check('    ... Full Map off / on: a new grid of 15, every tile connecting again' + tag, e.tiles().length === 15 && !e.tiles().includes(t) && e.tiles().every((s) => s._lmTileState === 'connecting'));
    }
    /* (13) opcode 18 on a settled tile: still spectating, camera kept, coverage waits for the next world
     * update (no new 17 needed), the target goes out again as a refresh */
    {
        const e = mk();
        e.app.setShowFullSpectator();
        e.tiles().forEach(e.handshake);
        const t = e.tiles()[0], now = Date.now();
        e.live(t, now);
        t._lmTileTick(now); t._lmCamAt = now + 40; t._lmTileTick(now + 50);
        const sent = t.socket.sent, cam = [t.viewX, t.viewY];
        check('    a settled tile with a fresh camera and world: live, coverage' + tag, t._lmCoverageOk(now + 50) && t._lmTileStateNow(now + 50) === 'live');
        t.handleMessage(e.op(18));
        check('(13) opcode 18 on a tile: spectate / free spectate and the camera kept, no coverage until the next world update' + tag, t.isSpectateEnabled && t.isFreeSpectate &&
            t._lmCamAt === now + 40 && t.viewX === cam[0] && t.viewY === cam[1] && !t._lmCoverageOk(now + 60) && e.timers.has(t.staticPositionController!));
        t._lmTileTick(now + 60);
        check('    ... the tile target is sent again at once' + tag, t.socket.sent === sent + 1, t.socket.sent - sent);
        t.time = t._lmWorldAt = now + 3000;
        check('    ... the next world update, no further 17 (camera 3 s old, on its target): live again' + tag, t._lmCoverageOk(now + 3010) && t._lmTileStateNow(now + 3010) === 'live');
        t.time = t._lmWorldAt = now - 60000; t._lmCamAt = now - 60000; t._openedAt = now - 70000;
        check('    camera and world updates a minute old: not arrived, no server view, no coverage, stalled' + tag, !t._lmTileArrived(null, now) && !t._lmServerViewWorld() && !t._lmCoverageOk(now) &&
            t._lmTileStateNow(now) === 'stalled');
    }
    /* (17) whatever agar.io's opcode 17 cadence: 17 every tick or only on change (world updates flowing)
     * keep a settled tile live at the settled send cadence; world updates stopping make it stalled */
    for (const every of [true, false]) {
        const e = mk();
        e.app.setShowFullSpectator();
        e.tiles().forEach(e.handshake);
        const t = e.tiles()[0], now = 1e12;
        e.live(t, now); t._openedAt = now - 20000;
        t._lmTileTick(now); t._lmCamAt = now + 40; t.time = t._lmWorldAt = now + 40;
        const s0 = t.socket.sent, states: Record<string, number> = {};
        for (let ms = 100; ms <= 10000; ms += 100) {
            const n = now + ms;
            t.time = t._lmWorldAt = n - 20; /* a whole opcode 16 every tick */
            if (every) t._lmCamAt = n - 20;
            t._lmTileTick(n);
            const st = t._lmTileStateNow(n); states[st] = (states[st] || 0) + 1;
        }
        const sends = t.socket.sent - s0;
        check('(17) opcode 17 ' + (every ? 'every tick' : 'only on change') + ': live for 10 s, coverage, refreshed once a second (not every 500 ms)' + tag,
            states.live === 100 && t._lmCoverageOk(now + 10000) && sends >= 9 && sends <= 11, JSON.stringify(states) + ' sends ' + sends);
        let n = now + 10000;
        for (let k = 0; k < 40; k++) { n += 100; if (every) t._lmCamAt = n; t._lmTileTick(n); }
        check('    ... world updates stop for 4 s: stalled, no coverage' + tag, t._lmTileStateNow(n) === (every ? 'stalled' : 'stalled') && !t._lmCoverageOk(n), t._lmTileStateNow(n));
    }
    /* (14) opcode 18 on the in-game spectator in free mode: it keeps following the cursor */
    {
        const e = mk();
        e.app.setShowIngameSpectator();
        const s = e.ingame()[0];
        s.socket.readyState = 1; s.socket.onopen!(); s.protocolKey = 5; s.clientKey = 7; s.sendSpectate(); s.sendFreeSpectate();
        const pc = s.positionController;
        s.handleMessage(e.op(18));
        check('(14) opcode 18 on the in-game spectator in free spectate: still free, its cursor sender kept' + tag, s.isFreeSpectate === true && s.isSpectateEnabled === true && !!pc && e.timers.has(pc));
    }
    /* (15) a duplicate tile and a tile index outside the plan are closed by the next border packet */
    {
        const e = mk();
        e.app.setShowFullSpectator();
        const dup = e.ctx.addFullSpectator(3), out = e.ctx.addFullSpectator(0);
        out.tile = 99;
        e.LM.addSpect();
        check('(15) a duplicate tile and one outside the plan: closed, the grid is 15 again, at most LM_FULLMAP_MAX spectator sockets' + tag, dup.closedByUser && out.closedByUser &&
            e.tiles().length === 15 && new Set(e.tiles().map((s) => s.tile)).size === 15 && e.ctx.spects.filter((s) => !s.player).length <= 15 && e.unitOk());
    }
    /* (16) a replay or Practice (integrity off): Full Map stays on quietly; back on agar.io the grid opens */
    {
        const e = mk();
        e.app.setShowFullSpectator();
        e.LM.flushSpecsData();
        Object.assign(e.LM, { ws: 'wss://imsolo.pro.replay:2000', integrity: false });
        e.LM.addSpect();
        check('(16) replay border: no "private server" toast, Full Map kept on, no tile', !e.ctx.toasts && e.ctx.lmSpecMode === 'full' && e.ctx.fullSpectator === true && e.tiles().length === 0);
        e.LM.ws = 'lm-practice://local'; e.LM.addSpect();
        check('    ... Practice: the same', !e.ctx.toasts && e.ctx.lmSpecMode === 'full');
        Object.assign(e.LM, { ws: 'wss://test', integrity: true });
        e.LM.addSpect();
        check('    ... back on agar.io: the 15 tiles open', e.tiles().length === 15);
        Object.assign(e.LM, { ws: 'wss://private:443', integrity: false });
        e.app.setShowFullSpectator(); e.app.setShowFullSpectator();
        check('    ... a real private server: the toast, Full Map off', e.ctx.toasts === 1 && e.ctx.lmSpecMode === 'off');
    }
    /* (18) Full Map refused is checked before anything closes: the in-game spectator stays */
    {
        const e = mk();
        e.app.setShowIngameSpectator();
        const ig = e.ingame()[0];
        Object.assign(e.LM, { ws: 'wss://private:443', integrity: false });
        e.app.setShowFullSpectator();
        check('(18) private server, in-game on, Full Map pressed: refused with the toast, in-game kept, mode in-game' + tag, e.ctx.toasts === 1 && e.ctx.lmSpecMode === 'ingame' &&
            e.ctx.ingameSpectator === true && !e.ctx.fullSpectator && !ig.closedByUser && e.ingame()[0] === ig && e.tiles().length === 0 && e.unitOk());
        Object.assign(e.LM, { ws: 'wss://imsolo.pro.replay:2000' });
        e.app.setFullSpectator();
        check('    ... a replay: refused quietly, in-game kept' + tag, e.ctx.toasts === 1 && e.ctx.lmSpecMode === 'ingame' && !ig.closedByUser);
    }
    /* (19) an in-game spectator that gave up: lmFullMapRetry reconnects it on the same object */
    {
        const e = mk();
        e.app.setShowIngameSpectator();
        const s = e.ingame()[0];
        s.socket.readyState = 1; s.socket.onopen!();
        s._reconnectAttempts = 8; e.drop(s);
        e.LM.addSpect();
        check('(19) in-game spectator gave up: failed, kept, no second one opened' + tag, s._lmTileState === 'failed' && !s.socket && e.ingame().length === 1 && e.ingame()[0] === s);
        const n0 = e.sockets.length;
        check('    ... lmFullMapRetry reconnects it on the same object' + tag, e.ctx.lmFullMapRetry() === 1 && e.sockets.length === n0 + 1 && !!s.socket && s._lmTileState === 'connecting' &&
            e.ingame().length === 1 && e.unitOk());
    }
    /* (20) in-game mode in Practice or a replay: nothing opened (new WebSocket('lm-practice://local') threw
     * on every Practice border; a replay got a socket to the replay URL), the mode kept quietly */
    {
        const e = mk();
        Object.assign(e.LM, { ws: 'lm-practice://local', integrity: false });
        const n0 = e.sockets.length;
        e.app.setShowIngameSpectator(); e.LM.addSpect();
        check('(20) Practice, in-game pressed: mode in-game, no socket opened' + tag, e.ctx.lmSpecMode === 'ingame' && e.sockets.length === n0 && e.ingame().length === 0);
        e.LM.ws = 'wss://imsolo.pro.replay:2000'; e.LM.addSpect();
        check('    ... a replay: still nothing opened' + tag, e.sockets.length === n0 && !e.ctx.toasts);
        Object.assign(e.LM, { ws: 'wss://test', integrity: true }); e.LM.addSpect();
        check('    ... back on a game server: the in-game spectator opens' + tag, e.ingame().length === 1);
    }
    /* (20b) Sigmally / Senpa (their borders reach addSpect since the one border path): spect.js has no
     * protocol for them, so the in-game spectator closes, nothing opens, the mode stays, the buttons hide */
    for (const st of ['sigmally', 'senpa']) {
        const e = mk();
        e.app.setShowIngameSpectator();
        const ig = e.ingame()[0], n0 = e.sockets.length;
        e.LM.serverType = st; e.LM.addSpect();
        check('(20b) ' + st + ' border, in-game on: spectator closed, no socket opened, mode kept, buttons hidden' + tag, !!ig && e.ingame().length === 0 &&
            e.sockets.length === n0 && e.ctx.lmSpecMode === 'ingame' && e.ctx.vis['#set-ingameSpectator'] === false && e.ctx.vis['#set-fullSpectator'] === false && e.unitOk());
        e.LM.serverType = 'agario'; e.LM.addSpect();
        check('    ... back on agar.io: the in-game spectator opens, buttons shown' + tag, e.ingame().length === 1 && e.ctx.vis['#set-ingameSpectator'] === true);
    }
    /* (20c) an Expanding Land private room: its URL holds a spent single-use ticket, so the in-game
     * spectator closes and nothing opens (it was refused and retried every 3 min); the mode stays */
    {
        const e = mk();
        e.ctx._lmIsRoomUrl = (u: string) => typeof u === 'string' && u.indexOf('/el-room/') !== -1;
        e.app.setShowIngameSpectator();
        const ig = e.ingame()[0], n0 = e.sockets.length;
        Object.assign(e.LM, { ws: 'wss://eu.expanding.land/el-room/ABCDEF?t=spent', integrity: false, serverType: 'expandingland' });
        e.LM.addSpect();
        check('(20c) private room border, in-game on: spectator closed, no socket opened, mode kept' + tag, !!ig && e.ingame().length === 0 &&
            e.sockets.length === n0 && e.ctx.lmSpecMode === 'ingame' && e.unitOk());
        Object.assign(e.LM, { ws: 'wss://test', integrity: true, serverType: 'agario' }); e.LM.addSpect();
        check('    ... back on agar.io: the in-game spectator opens' + tag, e.ingame().length === 1);
    }
    /* (21) Teams and Battle Royale: no Full Map grid (owner, until a recording shows it works there) */
    for (const gm of [':teams', ':battleroyale']) {
        const e = mk();
        e.LM.gameMode = gm;
        e.app.setShowIngameSpectator();
        const ig = e.ingame()[0];
        e.app.setShowFullSpectator(); e.LM.addSpect();
        check('(21) ' + gm + ': Full Map pressed: no tile, one toast, in-game kept, mode in-game' + tag, e.tiles().length === 0 && (e.ctx.warnings || []).length === 1 &&
            /fullMapModeOff/.test(e.ctx.warnings[0]) && e.ctx.lmSpecMode === 'ingame' && !ig.closedByUser && e.unitOk());
        /* Full Map on in FFA, then the player moves to this mode (reconnect: border packets again) */
        const f = mk();
        f.app.setShowFullSpectator();
        check('    ... FFA: Full Map on, 15 tiles' + tag, f.tiles().length === 15);
        f.LM.gameMode = gm; f.LM.addSpect();
        check('    ... moved to ' + gm + ': the tiles close, the mode stays full quietly' + tag, f.tiles().length === 0 && f.ctx.lmSpecMode === 'full' && !(f.ctx.warnings || []).length && f.unitOk());
        /* MB-R27: Full Map selected but suspended: a residual ordinary spectator (no tile) does not stay
         * either (the in-game mode is off while Full Map is the mode; only tiles were closed here) */
        f.ctx.addSpectator();
        const stray = f.ingame()[0];
        f.LM.addSpect();
        check('    ... MB-R27 suspended in ' + gm + ': a residual ordinary spectator is closed too, no tile opened' + tag, !!stray && stray.closedByUser && f.ingame().length === 0 &&
            f.tiles().length === 0 && f.ctx.lmSpecMode === 'full' && f.unitOk(), f.ingame().length);
        f.LM.gameMode = ':ffa'; f.LM.addSpect();
        check('    ... back in FFA: the 15 tiles open again' + tag, f.tiles().length === 15 && f.unitOk());
    }
    /* (22) at most 180 players on the server (owner), counted as the whole leaderboard: over it no grid,
     * quietly, the mode kept; opened again at 170 or fewer; tiles closed when it rises over 180 (units and
     * the in-game spectator untouched); no count yet after a connect: nothing opened until the first one */
    {
        const e = mk();
        const lb = (n: number) => { e.LM.leaderboard = Array.from({ length: n }, (_, i) => ({ nick: 'p' + i })); if (n > 0) e.LM._lmLbSeq = e.LM._connectSeq; e.LM._lmFullMapCrowdCheck(); };
        e.LM._lmFullMapCrowd = undefined;
        e.LM._lmLbSeq = 0;
        e.app.setShowFullSpectator(); e.LM.addSpect();
        check('(22) no leaderboard yet: Full Map on, nothing opened' + tag, e.ctx.lmSpecMode === 'full' && e.tiles().length === 0 && !e.ctx.toasts && !(e.ctx.warnings || []).length);
        check('    ... lmFullMapHealth: waiting for the player count, not the crowd' + tag, e.ctx.lmFullMapHealth().crowd === false && /player count/.test(e.ctx.lmFullMapHealth().reason));
        lb(0);
        check('    ... an empty leaderboard decides nothing' + tag, e.LM._lmFullMapCrowd === undefined && e.tiles().length === 0);
        lb(181); e.LM.addSpect();
        check('    ... 181 players: no tile, no toast, mode full' + tag, e.tiles().length === 0 && e.ctx.lmSpecMode === 'full' && !e.ctx.toasts && !(e.ctx.warnings || []).length);
        /* lmFullMapHealth said planned 15 with no tile and no reason while the count held the grid closed */
        const h = () => e.ctx.lmFullMapHealth();
        const held = h();
        check('    ... 181 players: lmFullMapHealth says the player limit holds the grid closed (crowd, reason)' + tag,
            held.planned === 15 && held.perTile.length === 0 && held.crowd === true && /180 players/.test(held.reason), JSON.stringify([held.planned, held.crowd, held.reason]));
        lb(175); e.LM.addSpect();
        check('    ... down to 175: still none (opens at 170)' + tag, e.tiles().length === 0 && h().crowd === true);
        lb(170);
        check('    ... down to 170: the 15 tiles open (from the leaderboard update)' + tag, e.tiles().length === 15 && e.unitOk());
        check('    ... open: lmFullMapHealth has no crowd and no reason' + tag, h().crowd === false && h().reason === '' && h().perTile.length === 15);
        const n0 = e.sockets.length;
        lb(178); lb(180); e.LM.addSpect();
        check('    ... 178 and 180: kept open, nothing reopened' + tag, e.tiles().length === 15 && e.sockets.length === n0);
        const grid = e.tiles();
        lb(181);
        check('    ... up to 181: the tiles close, the mode stays, the unit kept, no toast' + tag, e.tiles().length === 0 && grid.every((t) => t.closedByUser) && e.ctx.lmSpecMode === 'full' &&
            e.unitOk() && !(e.ctx.warnings || []).length);
        /* MB-R27: suspended by the count: a residual ordinary spectator is closed as well */
        e.ctx.addSpectator();
        const stray = e.ingame()[0];
        e.LM.addSpect();
        check('    ... MB-R27 suspended at 181: a residual ordinary spectator is closed too' + tag, !!stray && stray.closedByUser && e.ingame().length === 0 && e.tiles().length === 0 &&
            e.ctx.lmSpecMode === 'full' && e.unitOk(), e.ingame().length);
        /* the in-game spectator is not affected by the count */
        const g = mk();
        g.LM.leaderboard = Array.from({ length: 200 }, () => ({ nick: 'x' })); g.LM._lmFullMapCrowdCheck();
        g.app.setShowIngameSpectator();
        const ig = g.ingame()[0];
        g.LM.leaderboard.push({ nick: 'y' }); g.LM._lmFullMapCrowdCheck(); g.LM.addSpect();
        check('    ... 200 players: the in-game spectator opens and stays' + tag, !!ig && !ig.closedByUser && g.ingame().length === 1 && g.unitOk());
    }
    /* (22b) leaderboard received vs leaderboard length: an empty list is a count of 0 only when a whole
     * board of this connection (opcode 53, _lmLbSeq = _connectSeq) listed nobody; before the first
     * board, or after one of an earlier connection, it decides nothing. It was the same for both: a
     * server with nobody listed never opened the grid, and one emptied after 181 stayed closed */
    {
        const e = mk();
        const lb = (n: number, seq?: number) => { e.LM.leaderboard = Array.from({ length: n }, (_, i) => ({ nick: 'p' + i })); if (seq != null) e.LM._lmLbSeq = seq; e.LM._lmFullMapCrowdCheck(); };
        Object.assign(e.LM, { _lmFullMapCrowd: undefined, _connectSeq: 4, _lmLbSeq: 3 });
        e.app.setShowFullSpectator(); e.LM.addSpect();
        lb(0);
        check('(22b) an empty list, last whole board from an earlier connection: no count, nothing opened' + tag, e.LM._lmFullMapCrowd === undefined && e.tiles().length === 0);
        lb(0, 4);
        check('    ... a whole board of this connection with nobody in it: 0 players, the 15 tiles open' + tag, (e.LM._lmFullMapCrowd as unknown) === false && e.tiles().length === 15 && e.unitOk());
        lb(181, 4);
        check('    ... 181 players: closed again' + tag, (e.LM._lmFullMapCrowd as unknown) === true && e.tiles().length === 0 && e.unitOk());
        lb(175, 4);
        check('    ... 175: still closed (opens at 170)' + tag, e.tiles().length === 0);
        lb(0, 4);
        check('    ... everyone gone (a whole empty board): open again' + tag, (e.LM._lmFullMapCrowd as unknown) === false && e.tiles().length === 15 && e.ctx.lmSpecMode === 'full');
        const t = mk();
        Object.assign(t.LM, { _lmFullMapCrowd: undefined, _connectSeq: 2, gameMode: ':teams' });
        t.app.setShowIngameSpectator();
        t.app.setShowFullSpectator(); lb.call(null, 0); t.LM.leaderboard = []; t.LM._lmLbSeq = 2; t.LM._lmFullMapCrowdCheck(); t.LM.addSpect();
        check('    ... Teams: an empty board opens no grid either' + tag, t.tiles().length === 0 && t.ctx.lmSpecMode === 'ingame' && t.unitOk());
    }
    /* (25) the licence (or clan tag with '?' in the nick) changes: the buttons and the open spectators
     * follow it. Lost while a mode is on: the next border packet hides the buttons and turns the mode
     * off with its spectators (they stayed open behind hidden buttons); without it the keys turn
     * nothing on (they set the mode with nothing open, and the grid opened at a later border packet
     * once the licence was there); back: buttons shown, nothing opens without a key press */
    for (const mode of ['full', 'ingame']) {
        const e = mk();
        const press = () => (mode === 'full' ? e.app.setShowFullSpectator() : e.app.setShowIngameSpectator());
        const mine = () => (mode === 'full' ? e.tiles() : e.ingame());
        press(); e.LM.addSpect();
        const open0 = mine();
        check('(25) ' + mode + ' with the licence: on, buttons shown' + tag, open0.length === (mode === 'full' ? 15 : 1) && e.ctx.vis['#set-fullSpectator'] === true && e.ctx.vis['#set-ingameSpectator'] === true);
        e.ctx.proLicenceUID = null;
        e.LM.addSpect();
        check('    ... licence gone: the next border packet hides the buttons, the mode off, its spectators closed, the unit kept' + tag,
            e.ctx.vis['#set-fullSpectator'] === false && e.ctx.vis['#set-ingameSpectator'] === false && e.ctx.lmSpecMode === 'off' && !e.ctx.fullSpectator && !e.ctx.ingameSpectator &&
            open0.every((s) => s.closedByUser && !s.socket) && mine().length === 0 && e.unitOk());
        const n0 = e.sockets.length;
        e.app.setShowFullSpectator(); e.app.setShowIngameSpectator(); e.LM.addSpect(); e.LM.addSpect();
        check('    ... no licence: the keys turn nothing on (no mode, no socket)' + tag, e.ctx.lmSpecMode === 'off' && !e.ctx.fullSpectator && !e.ctx.ingameSpectator && e.sockets.length === n0 && !e.ctx.toasts);
        e.ctx.nick = 'me?'; e.ctx.clantag = 'ZZX';
        e.LM.addSpect();
        check('    ... the clan tag with \'?\' in the nick: buttons shown, nothing opened without a key' + tag, e.ctx.vis['#set-fullSpectator'] === true && e.ctx.lmSpecMode === 'off' && e.sockets.length === n0);
        press();
        check('    ... the key: on again' + tag, e.ctx.lmSpecMode === mode && mine().length === (mode === 'full' ? 15 : 1) && e.unitOk());
        e.ctx.clantag = 'OTHER';
        e.LM.addSpect();
        check('    ... another clan tag: off again, spectators closed' + tag, e.ctx.lmSpecMode === 'off' && mine().length === 0 && e.ctx.vis['#set-fullSpectator'] === false && e.unitOk());
    }
    /* (26) a server change while the tiles connect (LM.connect: flushSpecsData, then the new server's
     * border): the old sockets' events that still come (open, message, error, close) and their timers
     * (reconnect, 114 refusal wait) change nothing: no socket, timer or spectator comes back for the old
     * server; the new grid opens only with the new border, on the new server */
    {
        const e = mk();
        e.app.setShowFullSpectator();
        const old = e.tiles(), socks = old.map((s) => s.socket);
        const hs = socks.map((s) => [s.onopen, s.onmessage, s.onerror, s.onclose] as const);
        old[0].socket.readyState = 1; old[0].socket.onopen!();
        old[1].socket.readyState = 1; old[1].socket.onopen!(); old[1]._lmRefusePending();
        e.drop(old[2]); /* its reconnect is pending */
        const pending = e.timers.size;
        e.LM.flushSpecsData();
        Object.assign(e.LM, { ws: 'wss://next', mapOffsetFixed: false });
        const n0 = e.sockets.length, t0 = e.timers.size;
        const key = new Uint8Array([241, 1, 0, 0, 0]).buffer;
        socks.forEach((s, i) => { s.readyState = 1; const h = hs[i]; if (h[0]) h[0](); if (h[1]) h[1]({ data: key }); if (h[2]) (h[2] as () => void)(); s.readyState = 3; if (h[3]) h[3](); });
        [...e.timers.values()].forEach((t) => t.fn());
        check('(26) server change while the tiles connect: the old sockets\' late events and timers open nothing, arm nothing, bring no spectator back' + tag,
            pending >= 2 && t0 === 0 && e.timers.size === 0 && e.sockets.length === n0 && e.ctx.spects.filter((s) => !s.player).length === 0 &&
            old.every((s) => s.closedByUser && !s.socket && !s.protocolKey && s._lmTileState !== 'refused'), [pending, t0, e.timers.size, e.sockets.length - n0].join('/'));
        e.LM.addSpect();
        check('    ... nothing opens before the new server\'s border, the mode stays full' + tag, e.tiles().length === 0 && e.ctx.lmSpecMode === 'full' && e.sockets.length === n0);
        e.LM.mapOffsetFixed = true; e.LM.addSpect();
        check('    ... the new border: 15 new tiles, on the new server only' + tag, e.tiles().length === 15 && e.tiles().every((s) => old.indexOf(s) < 0) &&
            e.sockets.slice(n0).length === 15 && e.sockets.slice(n0).every((s) => s.url === 'wss://next'));
    }
    /* (27) the grid partly available: lmFullMapHealth counts what is really there: live, moving,
     * calibrating, refused (114), captcha (85), failed; covering = the views the ghost cells count as
     * coverage (live and moving), missing = planned tiles with no spectator; a replay / Practice and
     * the wait for the main border say why nothing is open (15 planned with no tile and no reason) */
    {
        const e = mk();
        e.app.setShowFullSpectator();
        const t = e.tiles().slice().sort((a, b) => a.tile! - b.tile!), now = Date.now();
        t.forEach((s) => { s.socket.readyState = 1; s.socket.onopen!(); s.mapOffsetFixed = true; s._lmOffsetFixedAt = now - 6000; });
        t.slice(0, 10).forEach((s) => e.live(s, now));
        t[9].viewX += 500;
        t[10]._lmSpectStop('refused', 'spectate mode is full (opcode 114)', 'pkg.fmg4w.spRefused');
        t[11]._lmSpectStop('refused', 'spectate mode is full (opcode 114)', 'pkg.fmg4w.spRefused');
        t[12]._lmSpectStop('captcha', 'captcha requested (opcode 85)', 'pkg.fmg4w.spCaptcha');
        t[13]._reconnectAttempts = 8; e.drop(t[13]);
        Object.assign(t[14], { viewX: 0, viewY: 0, scale: 0.4, _lmCamAt: now, time: now, _lmWorldAt: now }); /* fresh, orientation not verified */
        let h = e.ctx.lmFullMapHealth();
        check('(27) partial grid: 9 live, 1 moving, 1 calibrating, 2 refused, 1 captcha, 1 failed; 10 covering, none missing' + tag,
            h.planned === 15 && h.live === 9 && h.moving === 1 && h.calibrating === 1 && h.refused === 2 && h.captcha === 1 && h.failed === 1 && h.covering === 10 && h.missing === 0 &&
            h.perTile.length === 15 && h.perTile.filter((p) => p.covers).length === 10 && h.reason === '', JSON.stringify(h, (k, v) => (k === 'perTile' ? undefined : v)));
        e.ctx.spects = e.ctx.spects.filter((s) => s !== t[3]); /* (its socket stays open, outside spects: closed at the end) */
        h = e.ctx.lmFullMapHealth();
        check('    ... a tile with no spectator at all: missing 1, covering 9' + tag, h.missing === 1 && h.live === 8 && h.covering === 9 && h.perTile.length === 14);
        e.LM.mapOffsetFixed = false;
        check('    ... main border not known: the reason says so' + tag, /border/.test(e.ctx.lmFullMapHealth().reason));
        e.LM.mapOffsetFixed = true;
        Object.assign(e.LM, { ws: 'lm-practice://local', integrity: false });
        e.LM.addSpect();
        h = e.ctx.lmFullMapHealth();
        check('    ... Practice: every tile closed (no spectator of the live server kept), 15 missing, the reason says why, the unit kept' + tag,
            e.tiles().length === 0 && t.every((s) => s === t[3] || !s.socket) && h.missing === 15 && h.covering === 0 && /Practice/.test(h.reason) && e.ctx.lmSpecMode === 'full' && e.unitOk(), JSON.stringify([h.missing, h.reason]));
        t[3].closeConnection();
    }
    /* (28) lmFullMapHealth's four tests are four predicates, each the one its user runs, not one:
     * connected (socket open), calibrated (_lmFeedOk), covering (_lmCoverageOk: the settled
     * viewport boxes, world within 3 s) and contributing (lmSrcContributes, the frame's hide
     * step: world at most 400 ms behind the fresh main socket and at most 1 s old). A tile that
     * covers while the frame leaves its cells out was counted as if it were seen. */
    {
        type HealthTile = ReturnType<RealCtxMock['lmFullMapHealth']>['perTile'][number];
        const e = mk();
        e.app.setShowFullSpectator();
        const t = e.tiles().slice().sort((a, b) => a.tile! - b.tile!), now = Date.now();
        t.slice(0, 5).forEach((s) => { s.socket.readyState = 1; s.socket.onopen!(); s.mapOffsetFixed = true; s._lmOffsetFixedAt = now - 6000; });
        /* 0: connected, fresh camera and world, orientation not verified */
        Object.assign(t[0], { viewX: 0, viewY: 0, scale: 0.4, _lmCamAt: now, time: now, _lmWorldAt: now });
        /* 1: calibrated, its camera on its way (off its target, last opcode 17 1.5 s ago): no fresh view,
         * no coverage; its world updates are fresh, so the frame draws its cells (no camera test there) */
        e.live(t[1], now); t[1].viewX += 500; t[1]._lmCamAt = now - 1500;
        /* 2: covering, its world 600 ms behind the main socket's fresh updates: the frame leaves it out */
        e.live(t[2], now); t[2].time = t[2]._lmWorldAt = now - 600;
        /* 3: covering, no world update for 1.5 s (within the tile's 3 s): left out by the absolute stall too */
        e.live(t[3], now); t[3].time = t[3]._lmWorldAt = now - 1500;
        /* 4: contributing */
        e.live(t[4], now);
        e.LM._lmLastWorldUpdate = now;
        const h = e.ctx.lmFullMapHealth(), p = (i: number): Partial<HealthTile> => h.perTile.find((x) => x.tile === t[i].tile) || {};
        const flags = (i: number) => [p(i).connected, p(i).calibrated, p(i).covers, p(i).contributes].map((b) => (b ? 1 : 0)).join('');
        const same = t.every((s) => p(t.indexOf(s)).contributes === e.ctx.lmSrcContributes(s, Date.now()));
        check('(28) health buckets: connected 5, calibrated 4, covering 3, contributing 2 (connected only / calibrated, camera moving: no coverage, cells drawn / covering, stalled / contributing)' + tag,
            h.connected === 5 && h.calibrated === 4 && h.covering === 3 && h.contributing === 2 && flags(0) === '1000' && flags(1) === '1101' && flags(2) === '1110' &&
            flags(3) === '1110' && flags(4) === '1111' && flags(5) === '0000' && same, JSON.stringify([h.connected, h.calibrated, h.covering, h.contributing, [0, 1, 2, 3, 4, 5].map(flags)]));
        check('    ... the tile states stay as they were: the stalled covering tiles are "live", live is not contributing' + tag,
            h.live === 3 && h.calibrating === 1 && h.connecting === 11 && p(2).state === 'live' && p(3).state === 'live', JSON.stringify(h, (k, v) => (k === 'perTile' ? undefined : v)));
        /* the main socket's updates late too (a busy page): only the absolute 1 s stall is left */
        e.LM._lmLastWorldUpdate = now - 450;
        const busy = e.ctx.lmFullMapHealth();
        check('    ... main socket late too: the 600 ms tile contributes again, the 1.5 s one not (the frame\'s rule)' + tag,
            busy.contributing === 3 && busy.perTile.find((x) => x.tile === t[2].tile)!.contributes === true && busy.perTile.find((x) => x.tile === t[3].tile)!.contributes === false && busy.covering === 3);
        e.LM._lmLastWorldUpdate = 0;
        e.app.setShowFullSpectator();
    }
    /* (28b) contributing needs a whole world update on the tile's current socket: calibrated before
     * the first one (_lmWorldStamp 0: not stalled, nothing stopped) it was counted as contributing.
     * Ready (lmSrcFeeds) and the calibration do not wait for it; a stall takes it away, the next
     * update brings it back; a dropped socket or a reconnect's new socket (new generation) does not
     * contribute before its own first update; a spect.js without _lmWorldStamp counts as before */
    {
        type HealthTile = ReturnType<RealCtxMock['lmFullMapHealth']>['perTile'][number];
        const e = mk();
        e.app.setShowFullSpectator();
        const s = e.tiles().slice().sort((a, b) => a.tile! - b.tile!)[0], now = Date.now();
        s.socket.readyState = 1; s.socket.onopen!(); s.mapOffsetFixed = true; s._lmOffsetFixedAt = now - 6000;
        e.LM._lmLastWorldUpdate = now;
        const raw = s._lmTileRaw(now); s.viewX = raw[0]; s.viewY = raw[1]; s.scale = 0.4; s._lmCamAt = now;
        const pt = (): Partial<HealthTile> => e.ctx.lmFullMapHealth().perTile.find((x) => x.tile === s.tile) || {};
        const contrib = () => e.ctx.lmSrcContributes(s, Date.now()), count = () => e.ctx.lmFullMapHealth().contributing;
        const preVerify = !contrib() && !e.ctx.lmSrcFeeds(s, now) && s._lmOri !== 'VERIFIED';
        /* the orientation votes (detectOrientation / _lmCalibrate / own cells call _lmOriVote) verify it with no world update yet */
        const c = s._lmOriIndex(); s._lmOriVote(c, 'test'); s._lmOriVote(c, 'test');
        const p0 = pt();
        check('(28b) calibrated before the first world update: calibration completes, ready (lmSrcFeeds), not stalled, not contributing' + tag,
            preVerify && s._lmOri === 'VERIFIED' && s._lmWorldStamp() === 0 && e.ctx.lmSrcFeeds(s, now) && !e.ctx._lmMbStalled(s, now) && !contrib() &&
            p0.calibrated === true && p0.connected === true && p0.contributes === false && p0.worldAge === -1 && count() === 0, JSON.stringify(p0));
        s.time = s._lmWorldAt = Date.now();
        check('    ... a whole world update: contributing (health and lmSrcContributes)' + tag, contrib() && pt().contributes === true && count() === 1);
        s.time = s._lmWorldAt = Date.now() - 600;
        const late = !contrib() && pt().contributes === false;
        s.time = s._lmWorldAt = Date.now() - 1500;
        check('    ... no world update since: 600 ms behind the fresh main socket, then 1.5 s: not contributing, still calibrated' + tag,
            late && !contrib() && pt().contributes === false && pt().calibrated === true && count() === 0);
        s.time = s._lmWorldAt = Date.now();
        check('    ... world updates again: contributing again' + tag, contrib() && count() === 1);
        const g0 = s.connectionGeneration;
        e.drop(s);
        check('    ... socket dropped (reconnect pending): not contributing, not ready' + tag, !s.socket && !contrib() && !e.ctx.lmSrcFeeds(s) && count() === 0);
        [...e.timers.values()].filter((x) => x.ms === 1000 && !x.repeat).forEach((x) => x.fn());
        s.socket.readyState = 1; s.socket.onopen!(); s.mapOffsetFixed = true; s._lmOri = 'VERIFIED';
        check('    ... the reconnect\'s new socket (new generation), calibrated: not contributing before its own first world update' + tag,
            s.connectionGeneration > g0 && s._lmWorldStamp() === 0 && e.ctx.lmSrcFeeds(s) && !contrib() && pt().contributes === false && count() === 0, s.connectionGeneration + ' / ' + g0);
        s.time = s._lmWorldAt = Date.now();
        check('    ... its first world update: contributing' + tag, contrib() && count() === 1);
        s.closeConnection();
        check('    ... closed: not contributing' + tag, !contrib());
        const old = { number: 99, player: false, _lmFeedOk: () => true };
        check('    ... a spect.js without _lmWorldStamp (older cached copy): contributing as before (it cannot say)' + tag, e.ctx.lmSrcContributes(old, Date.now()) === true);
        e.LM._lmLastWorldUpdate = 0;
        e.app.setShowFullSpectator();
    }
    /* (29) A1: a tile whose socket stays open but is no longer served (stalled) kept that socket for good
     * (nothing reconnects an open socket, the reconcile counts it present): closed after 10 s stalled,
     * its close event takes the reconnect backoff on the same tile; a live tile is never closed */
    {
        const e = mk();
        e.app.setShowFullSpectator();
        e.tiles().forEach(e.handshake);
        const t = e.tiles()[6], u = e.tiles()[7], sock = t.socket, now = Date.now();
        e.live(t, now - 300000); t._openedAt = now - 600000;
        t._lmTileTick(now);
        const st = t._lmTileStateNow(now);
        t._lmTileTick(now + 5000);
        const kept = !sock.closed;
        t._lmTileTick(now + 10100);
        check('(29) A1 stalled tile: kept 5 s, its socket closed after 10 s stalled' + tag, st === 'stalled' && kept && !!sock.closed && e.unitOk(), [st, kept, !!sock.closed].join());
        const n0 = e.sockets.length;
        if (sock.onclose) sock.onclose();
        const rt = t.reconnectTimer != null ? e.timers.get(t.reconnectTimer) : undefined;
        if (rt && t.reconnectTimer != null) { e.timers.delete(t.reconnectTimer); rt.fn(); }
        check('    ... the close takes the reconnect backoff: a new socket on the same tile, no new tile' + tag, !!rt && rt.ms <= 30000 && e.sockets.length === n0 + 1 &&
            !!t.socket && t.socket !== sock && e.tiles().includes(t) && e.tiles().length === 15 && e.unitOk(), rt && rt.ms);
        e.live(u, now); u._openedAt = now - 600000;
        for (let ms = 0; ms <= 20000; ms += 100) { u._lmCamAt = u.time = u._lmWorldAt = now + ms - 20; u._lmTileTick(now + ms); }
        check('    ... a live tile over 20 s: never closed' + tag, u.isSocketOpen() && !u.socket.closed);
        e.app.setShowFullSpectator();
    }
    /* (30) A1: a tile that gave up (8 failed reconnects, ~2 min) stayed failed for good after a short outage
     * (main border packets never reopen it): a slow retry after 3 min reconnects it on the same object with a
     * new budget; lmFullMapRetry or Full Map off take the pending retry with them */
    {
        const e = mk();
        e.app.setShowFullSpectator();
        e.tiles().forEach(e.handshake);
        const t = e.tiles()[4];
        t._reconnectAttempts = 8; e.drop(t);
        const id = t.reconnectTimer, rt = id && e.timers.get(id);
        e.LM.addSpect(); e.LM.addSpect();
        check('(30) A1 a tile that gave up: failed, kept, a slow retry pending (3 min)' + tag, t._lmTileState === 'failed' && !t.socket && !!rt && rt.ms === 180000 &&
            e.tiles().length === 15 && e.tiles().includes(t), rt && rt.ms);
        const n0 = e.sockets.length;
        if (rt) { e.timers.delete(id); rt.fn(); }
        check('    ... it fires: the same tile reconnects with a new budget (one new socket, no new tile)' + tag, e.sockets.length === n0 + 1 && !!t.socket &&
            t._lmTileState === 'connecting' && t._reconnectAttempts === 0 && e.tiles().length === 15 && e.tiles().includes(t) && e.unitOk());
        t._reconnectAttempts = 8; if (t.socket) e.drop(t);
        const id2 = t.reconnectTimer;
        const n = e.ctx.lmFullMapRetry();
        check('    ... lmFullMapRetry before it: reconnects at once, the slow retry goes' + tag, n === 1 && !!id2 && !e.timers.has(id2) && !!t.socket);
        t._reconnectAttempts = 8; if (t.socket) e.drop(t);
        const id3 = t.reconnectTimer;
        e.app.setShowFullSpectator();
        check('    ... Full Map off: no retry left' + tag, !!id3 && !e.timers.has(id3) && e.tiles().length === 0);
    }
    /* (31) A1: visiting a private server (no integrity) with Full Map on turned Full Map off for good (the
     * reconcile's "private server" toast and mode off): the tiles close quietly, the mode stays (as a replay
     * or Practice), back on agar.io the grid opens again; the user's own press keeps the toast (16, 18) */
    {
        const e = mk();
        e.app.setShowFullSpectator();
        const grid = e.tiles();
        Object.assign(e.LM, { ws: 'wss://private:443', integrity: false });
        e.LM.addSpect(); e.LM.addSpect();
        check('(31) A1 private server with Full Map on: no toast, the mode kept, the tiles closed' + tag, !e.ctx.toasts && e.ctx.lmSpecMode === 'full' && e.ctx.fullSpectator === true &&
            grid.length === 15 && grid.every((s) => s.closedByUser) && e.tiles().length === 0 && e.unitOk(), [e.ctx.toasts, e.ctx.lmSpecMode, e.tiles().length].join());
        check('    ... lmFullMapHealth says why nothing is open' + tag, /private/.test(e.ctx.lmFullMapHealth().reason), e.ctx.lmFullMapHealth().reason);
        Object.assign(e.LM, { ws: 'wss://test', integrity: true });
        e.LM.addSpect();
        check('    ... back on agar.io: the 15 tiles open again' + tag, e.ctx.lmSpecMode === 'full' && e.tiles().length === 15 && e.unitOk());
        e.app.setShowFullSpectator();
    }
    /* (32) A1: a tile's captcha (opcode 87) waits in the one v3 queue of the real ogario/captcha.js behind
     * the main client's: a tile whose socket is gone is skipped before execute (it held the next request), and a
     * tile's failed check neither toasts nor opens the main menu; the main client's failure still does */
    {
        interface CaptchaPend { ok: (tok: string) => void; bad: (err: unknown) => void; done?: boolean; }
        const e = mk();
        const pend: CaptchaPend[] = [];
        e.ctx.document = { getElementById: () => ({ style: {} }) };
        e.ctx.grecaptchaV3 = { render: () => 1, reset() { }, execute: () => ({ then(ok: (tok: string) => void, bad: (err: unknown) => void) { pend.push({ ok, bad }); } }) };
        vm.runInContext(_lmReadSource(_lmResolvePath('ogario/captcha.js')), e.ctx);
        e.app.setShowFullSpectator();
        e.tiles().forEach(e.handshake);
        const a = e.tiles()[2], b = e.tiles()[3];
        let mainTok: string | null = null;
        e.ctx.agarCaptcha.requestCaptchaV3('play', (tok: string) => { mainTok = tok; });
        a.handleMessage(e.op(87)); b.handleMessage(e.op(87));
        e.drop(a);
        pend[0].ok('m');
        const executed = pend.length;
        const sent = b.socket.sent;
        if (pend[1]) pend[1].ok('t');
        check('(32) A1 captcha queue: the dropped tile\'s request skipped, the next tile\'s executed and answered on its socket' + tag,
            mainTok === 'm' && executed === 2 && b.socket.sent === sent + 1, [executed, b.socket.sent - sent].join());
        const fail2 = () => {
            pend[pend.length - 1].bad('x');
            [...e.timers.entries()].filter(([, x]) => x.ms === 500).forEach(([k, x]) => { e.timers.delete(k); x.fn(); });
            pend[pend.length - 1].bad('x');
        };
        b.handleMessage(e.op(87)); fail2();
        check('    ... a tile\'s check failing twice: no toast, no menu' + tag, !e.ctx.toasts && !e.ctx.menuShown, [e.ctx.toasts, e.ctx.menuShown].join());
        e.ctx.agarCaptcha.requestCaptchaV3('play', () => { }); fail2();
        /* the menu as before: not over the living unit you control (captcha.js lmReopenMenu) */
        check('    ... the main client\'s check failing twice: the toast and the menu as before' + tag, e.ctx.toasts === 1 && (e.ctx.menuShown || 0) === (withUnit ? 0 : 1), [e.ctx.toasts, e.ctx.menuShown].join());
        /* two failing checks in the queue: a retry that waited behind the other keeps its retried state, so each
         * ends with its toast after one retry (the retries lost it and swapped forever, no toast, no menu) */
        {
            const t0 = e.ctx.toasts || 0;
            e.ctx.agarCaptcha.requestCaptchaV3('play', () => { }); e.ctx.agarCaptcha.requestCaptchaV3('play', () => { });
            let rounds = 0;
            while (rounds < 8 && (e.ctx.toasts || 0) - t0 < 2) {
                const p = pend[pend.length - 1];
                if (p.done) break;
                p.done = true; p.bad('x'); rounds++;
                [...e.timers.entries()].filter(([, x]) => x.ms === 500).forEach(([k, x]) => { e.timers.delete(k); x.fn(); });
            }
            check('    ... two failing checks queued: each retried once, then its toast (no endless swap)' + tag, (e.ctx.toasts || 0) - t0 === 2 && rounds === 4, [(e.ctx.toasts || 0) - t0, rounds].join());
        }
        /* opcode 85 (reCAPTCHA v2) while v2 never loaded: it waits ~15 s for it, then the load-failed toast and the
         * menu as the v3 path (it returned silently); a second request while it waits adds no second toast */
        {
            const t0 = e.ctx.toasts || 0, m0 = e.ctx.menuShown || 0;
            e.ctx.agarCaptcha.requestCaptcha(); e.ctx.agarCaptcha.requestCaptcha();
            let waits = 0;
            while (waits < 30 && (e.ctx.toasts || 0) === t0) {
                const w = [...e.timers.entries()].find(([, x]) => x.ms === 1000 && x.fn.name === 'wait');
                if (!w) break;
                e.timers.delete(w[0]); w[1].fn(); waits++;
            }
            check('    ... reCAPTCHA v2 never loaded (opcode 85): after 15 s of waiting one toast and the menu as v3' + tag,
                (e.ctx.toasts || 0) - t0 === 1 && waits === 15 && (e.ctx.menuShown || 0) - m0 === (withUnit ? 0 : 1), [(e.ctx.toasts || 0) - t0, waits, (e.ctx.menuShown || 0) - m0].join());
        }
        e.app.setShowFullSpectator();
    }
    /* (33) Idea 06: group-aware Full Map renewal. A tile stalled LM_TILE_RENEW_MS is renewed as before when the
     * others are served (an isolated stall); when the grid goes silent together (page frozen or throttled, an
     * outage, the main socket too) the renewals wait LM_TILE_GROUP_HOLD_MS and then go one per
     * LM_TILE_RENEW_GAP_MS, all within that bound; the coverage stays truthful (stalled, not covering or
     * contributing); a camera without world updates is no silence; refused / captcha tiles are never reconnected;
     * a private server ends the episode; the players (playing, with a unit) are never touched; Rotate Map moves no
     * tile target. A fake clock (Date.now) drives the tile ticks every 100 ms. */
    interface SpectStatics {
        LM_TILE_RENEW_MS: number;
        LM_TILE_GROUP_HOLD_MS: number;
        LM_TILE_RENEW_GAP_MS: number;
        LM_TILE_Q_MS: number;
        LM_TILE_Q_MAX: number;
        LM_TILE_Q_HARD_MS: number;
        _lmTileGroup: { since: number; gap: boolean; holdAt: number; renewAt: number; eligible: number; [k: string]: unknown };
        _lmGridEpoch: number;
        _lmTileIllegal?: number;
        _lmTileIllegalLast?: string;
        _lmTQ?: { q: unknown[]; head: number; late: number; dropped: number; shed: number; renewed: number; shedAt: number };
        _lmTQShed?: (clock: number, force: boolean) => boolean;
        _lmTileGroupNow(n: number): { at: number; holdAt: number; renewAt: number; gap: boolean; since: number; eligible: number; correlated: boolean; ws: string; grid: number };
        prototype: { _lmTileTo: (...a: unknown[]) => unknown };
    }
    {
        const K = (e: { ctx: RealCtxMock }) => vm.runInContext('({ renew: Spect.LM_TILE_RENEW_MS, hold: Spect.LM_TILE_GROUP_HOLD_MS, gap: Spect.LM_TILE_RENEW_GAP_MS })', e.ctx) as { renew: number; hold: number; gap: number };
        const G = (e: { ctx: RealCtxMock }) => vm.runInContext('Spect._lmTileGroup', e.ctx) as SpectStatics['_lmTileGroup'];
        const start = () => {
            const e = mk();
            let clock = Date.now();
            const RealDate = Date;
            e.ctx.Date = class extends RealDate { static override now() { return clock; } } as unknown as DateConstructor;
            e.LM.play = true;
            e.app.setShowFullSpectator();
            const tiles = e.tiles();
            tiles.forEach(e.handshake);
            const t0 = clock;
            tiles.forEach((t) => { e.live(t, t0); t._openedAt = t0 - 600000; });
            e.LM._lmLastWorldUpdate = t0;
            const fresh = (t: SpectMock, n: number) => { t._lmCamAt = t.time = t._lmWorldAt = n - 20; };
            const closed = new Map<SpectMock, number>();
            /* tile ticks every 100 ms from..to; feed(n) (packets) and at(n) (observations) before each round */
            const run = (from: number, to: number, feed?: ((n: number) => void) | null, at?: ((n: number) => void) | null) => {
                for (let n = from; n <= to; n += 100) {
                    clock = n;
                    if (feed) feed(n);
                    if (at) at(n);
                    for (const t of tiles) {
                        const s = t.socket;
                        if (!s || s.closed) continue;
                        t._lmTileTick(n);
                        if (s.closed && !closed.has(t)) closed.set(t, n);
                    }
                }
            };
            /* when a tile live at t0 and stalled since is due for renewal: its first tick past the camera / world
             * freshness (t0 + 3100) plus LM_TILE_RENEW_MS */
            const due = t0 + 3100 + K(e).renew + 100;
            return { e, tiles, t0, fresh, closed, run, due, k: K(e), times: () => [...closed.values()].sort((a, b) => a - b), setClock: (v: number) => { clock = v; } };
        };
        const spaced = (times: number[], gap: number) => times.slice(1).every((v, i) => v - times[i] >= gap);
        {
            const s = start(), bad = s.tiles[6];
            s.run(s.t0 + 100, s.t0 + 30000, (n: number) => { s.e.LM._lmLastWorldUpdate = n; s.tiles.forEach((t) => { if (t !== bad) s.fresh(t, n); }); });
            check('(33) Idea 06 one tile stalls, the others served: renewed as before (10 s after it stalled), alone, no delay episode' + tag,
                s.closed.get(bad) === s.due && s.due === s.t0 + 13200 && s.closed.size === 1 && !G(s.e).since && s.e.unitOk() && s.e.LM.play === true, [s.closed.get(bad)! - s.t0, s.closed.size].join());
        }
        {
            const s = start();
            interface MidSnap { h: ReturnType<RealCtxMock['lmFullMapHealth']>; st: string[]; covers: number; contrib: number; }
            let mid: MidSnap | null = null, sent0: string | null = null, sent1: string | null = null;
            const half = s.due + s.k.hold / 2;
            s.run(s.t0 + 100, s.t0 + 60000, null, (n: number) => {
                if (n === half - 100) sent0 = s.tiles.map((t) => t._lmTileSentX + ',' + t._lmTileSentY).join();
                if (n === half) {
                    mid = { h: s.e.ctx.lmFullMapHealth(), st: s.tiles.map((t) => t._lmTileStateNow(n)), covers: s.tiles.filter((t) => t._lmCoverageOk(n)).length,
                        contrib: s.tiles.filter((t) => s.e.ctx.lmSrcContributes(t, n)).length };
                    s.e.LM.vnr = 2; /* Rotate Map in the middle of the hold */
                }
                if (n === half + 2000) { sent1 = s.tiles.map((t) => t._lmTileSentX + ',' + t._lmTileSentY).join(); s.e.LM.vnr = 0; }
            });
            const m = mid as MidSnap | null;
            const times = s.times();
            check('(33) every tile silent together (the main socket too): none renewed at its 10 s mark, the first one ' + s.k.hold + ' ms later' + tag,
                times[0] === s.due + s.k.hold, times[0] - s.due);
            check('    ... then one tile per ' + s.k.gap + ' ms, never two in one gap; all 15 renewed within the bound (hold + 14 gaps)' + tag,
                times.length === 15 && spaced(times, s.k.gap) && times[14] <= s.due + s.k.hold + 14 * s.k.gap + 100, times.map((v) => v - s.due).join());
            check('    ... during the hold the coverage stays truthful: every tile stalled, none covering or contributing, the delay reported' + tag,
                !!m && m.st.every((x) => x === 'stalled') && m.h.stalled === 15 && m.h.covering === 0 && m.covers === 0 && m.contrib === 0 &&
                m.h.group.correlated === true && m.h.group.silent === 15 && m.h.group.eligible === 15 && m.h.group.mainSilent === true && m.h.group.holdMs > 0,
                m && JSON.stringify(m.h.group));
            check('    ... Rotate Map during the hold: the same tile targets, the same schedule; playing and the unit untouched' + tag,
                !!sent0 && sent0 === sent1 && s.e.unitOk() && s.e.LM.play === true && s.e.ctx.spects.every((t) => !t.player || !t.closedByUser));
        }
        {
            const s = start(), all = (n: number) => { s.e.LM._lmLastWorldUpdate = n; s.tiles.forEach((t) => s.fresh(t, n)); };
            s.run(s.t0 + 100, s.t0 + 5000, all);
            s.run(s.t0 + 65000, s.t0 + 65000);
            const gap = G(s.e).gap, stalled = s.tiles.filter((t) => t._lmTileStateNow(s.t0 + 65000) === 'stalled').length;
            s.run(s.t0 + 65100, s.t0 + 90000, all);
            check('(33) a hidden / frozen page resumed after 60 s without a tick, its queued packets right after: stalled at the resume (truthful), no tile renewed' + tag,
                gap === true && stalled === 15 && s.closed.size === 0 && s.tiles.every((t) => t._lmTileStateNow(s.t0 + 90000) === 'live'), [gap, stalled, s.closed.size].join());
        }
        {
            const s = start(), all = (n: number) => { s.e.LM._lmLastWorldUpdate = n; s.tiles.forEach((t) => s.fresh(t, n)); };
            s.run(s.t0 + 100, s.t0 + 5000, all);
            s.run(s.t0 + 5100, s.t0 + 9000);
            const resume = s.t0 + 69000;
            s.run(resume, resume + 60000);
            const times = s.times();
            check('(33) a page resumed with the whole grid stalled past its 10 s (the sockets dead): no burst at the resume, the hold, then one per gap, all within the bound' + tag,
                times.length === 15 && times[0] === resume + s.k.hold && spaced(times, s.k.gap) && times[14] <= resume + s.k.hold + 14 * s.k.gap + 100, times.map((v) => v - resume).join());
        }
        {
            const s = start(), cam = s.tiles[3];
            let camSt: [string, boolean, boolean] | null = null;
            s.run(s.t0 + 100, s.t0 + 40000, (n: number) => { cam._lmCamAt = n - 20; }, (n: number) => { if (n === s.t0 + 5000) camSt = [cam._lmTileStateNow(n), cam._lmCoverageOk(n), (cam._lmSilent as (ms: number) => boolean)(n)]; });
            const cs = camSt as [string, boolean, boolean] | null;
            const others = [...s.closed.entries()].filter(([t]) => t !== cam).map(([, v]) => v);
            check('(33) camera (17) without world updates in a silent grid: stalled and not covering, but no silence: renewed at its own 10 s mark; the silent ones held' + tag,
                !!cs && cs.join() === 'stalled,false,false' && s.closed.get(cam) === s.due && others.length === 14 && Math.min(...others) === s.due + s.k.hold,
                [cs, s.closed.get(cam)! - s.t0, Math.min(...others) - s.due].join());
        }
        {
            const s = start(), a = s.tiles[2], b = s.tiles[9];
            s.run(s.t0 + 100, s.t0 + 4000);
            a.handleMessage(s.e.op(114));
            const rid = a._lmRefuseTimer, rt = rid != null ? s.e.timers.get(rid) : undefined;
            if (rt && rid != null) { s.e.timers.delete(rid); rt.fn(); }
            b.handleMessage(s.e.op(85));
            const n0 = s.e.sockets.length;
            s.run(s.t0 + 4100, s.t0 + 60000);
            s.e.LM.addSpect();
            check('(33) refused (114) and captcha (85) tiles in a silent grid: not counted, never reconnected; the other 13 renewed, held then spaced' + tag,
                a._lmTileState === 'refused' && b._lmTileState === 'captcha' && !a.socket && !b.socket && !s.closed.has(a) && !s.closed.has(b) && s.e.sockets.length === n0 &&
                s.e.ctx.lmFullMapRetry() === 0 && s.closed.size === 13 && s.times()[0] === s.due + s.k.hold && spaced(s.times(), s.k.gap) && s.e.unitOk(),
                [a._lmTileState, b._lmTileState, s.e.sockets.length - n0, s.closed.size, s.times().map((v) => v - s.due)].join());
        }
        {
            const s = start();
            s.run(s.t0 + 100, s.t0 + 15000);
            const held = s.closed.size === 0 && G(s.e).since > 0 && G(s.e).holdAt === s.due;
            Object.assign(s.e.LM, { ws: 'wss://private:443', integrity: false });
            s.e.LM.addSpect();
            const quiet = s.tiles.every((t) => t.closedByUser && !t.socket) && s.e.tiles().length === 0 && s.e.ctx.lmSpecMode === 'full' && !s.e.ctx.toasts;
            Object.assign(s.e.LM, { ws: 'wss://test', integrity: true });
            s.e.LM.addSpect();
            const g2 = s.e.tiles();
            g2.forEach(s.e.handshake);
            g2[0]._lmTileTick(s.t0 + 15100);
            const g = G(s.e);
            check('(33) a private server in the hold: the tiles closed quietly (mode kept); back on agar.io the new grid starts with no delay episode' + tag,
                held && quiet && g2.length === 15 && g.eligible === 0 && g.since === 0 && g.holdAt === 0 && s.e.unitOk(), [held, quiet, g2.length, g.since, g.holdAt].join());
        }
        /* OP-R09: the group state is of one grid (Spect._lmTileGroupScope: the main server, its connection,
         * the grid epoch). An episode with its hold over and its spaced renewals going (since, holdAt,
         * renewAt set), then the scope changed in the same tick round (the cached round is not returned) */
        const S = (e: { ctx: RealCtxMock }) => vm.runInContext('Spect', e.ctx) as SpectStatics;
        const episode = () => {
            const s = start(), n = s.due + s.k.hold + 1500;
            s.run(s.t0 + 100, n);
            const g = G(s.e), on = s.closed.size === 2 && g.since > 0 && g.holdAt === s.due && g.renewAt === s.due + s.k.hold + 1000 && g.at === n;
            const cached = S(s.e)._lmTileGroupNow(n + 20).at === n;
            return Object.assign(s, { n, on: on && cached, epoch: S(s.e)._lmGridEpoch });
        };
        const reset = (g: ReturnType<SpectStatics['_lmTileGroupNow']>, at: number) => g.at === at && g.holdAt === 0 && g.renewAt === 0 && g.gap === false;
        {
            const s = episode();
            s.e.LM.ws = 'wss://test-2';
            const g = S(s.e)._lmTileGroupNow(s.n + 50);
            check('(33) OP-R09 an episode in its renewals, then a new arena (main ws) within the tick round: reset, the old tiles not counted' + tag,
                s.on && reset(g, s.n + 50) && g.since === 0 && g.eligible === 0 && g.ws === 'wss://test-2', JSON.stringify(g));
        }
        {
            const s = episode();
            s.e.LM._connectSeq = (s.e.LM._connectSeq || 0) + 1;
            const at = s.n + 50;
            s.setClock(at);
            const g = S(s.e)._lmTileGroupNow(at), g0 = Object.assign({}, g);
            const h = s.e.ctx.lmFullMapHealth();
            /* the 13 still silent: a new episode, its own hold from its first held renewal */
            s.run(s.n + 100, s.n + s.k.hold + 3000);
            const later = s.times().slice(2);
            check('(33) OP-R09 same URL, a new main connection (_connectSeq): reset in the round; a new episode with its own hold, then one per gap' + tag,
                s.on && reset(g0, at) && g0.since === at && g0.correlated === true && g0.eligible === 13 &&
                later.length > 0 && later[0] === s.n + 100 + s.k.hold && spaced(s.times(), s.k.gap),
                [JSON.stringify(g0), later.map((v) => v - s.n)].join(' / '));
            check('    ... the coverage stays truthful: the silent tiles stalled, none covering; the health shows the new episode, not the old hold' + tag,
                h.stalled === 13 && h.covering === 0 && h.group.delayMs === 0 && h.group.holdMs === 0, JSON.stringify(h.group));
        }
        {
            const s = episode();
            s.e.app.setShowFullSpectator(); s.e.app.setShowFullSpectator();
            /* before the new grid's first tick: the health reports no round and no episode of the old grid */
            const hg = s.e.ctx.lmFullMapHealth().group;
            const g = S(s.e)._lmTileGroupNow(s.n + 50);
            check('(33) OP-R09 Full Map off and on within the round: a new grid (epoch), the old episode, hold and spacing gone' + tag,
                s.on && S(s.e)._lmGridEpoch === s.epoch + 1 && s.e.tiles().length === 15 && reset(g, s.n + 50) && g.since === 0 && g.grid === s.epoch + 1 && s.e.unitOk(), JSON.stringify(g));
            check('    ... lmFullMapHealth before its first round: no age, nothing counted, no delay or hold' + tag,
                hg.age === -1 && hg.eligible === 0 && hg.silent === 0 && hg.correlated === false && hg.delayMs === 0 && hg.holdMs === 0, JSON.stringify(hg));
        }
        {
            const s = episode();
            Object.assign(s.e.LM, { _lmFullMapCrowd: true }); s.e.LM.addSpect();
            const closed = s.e.tiles().length === 0 && s.e.ctx.lmSpecMode === 'full';
            Object.assign(s.e.LM, { _lmFullMapCrowd: false }); s.e.LM.addSpect();
            /* the grid opened again 60 s later: no tick gap carried from the old grid */
            const at = s.n + 60000, g = S(s.e)._lmTileGroupNow(at);
            check('(33) OP-R09 the grid closed (crowd) and replaced 60 s later: a new epoch, no false tick gap, no episode or spacing' + tag,
                s.on && closed && s.e.tiles().length === 15 && S(s.e)._lmGridEpoch === s.epoch + 1 && reset(g, at) && g.since === 0 && s.e.unitOk(), JSON.stringify(g));
        }
        {
            /* a tile renewed in the episode reconnects (onclose's backoff, a new socket) and one tile of the grid
             * is reopened beside the others (LM.addSpect): the same grid, the episode, its hold and spacing go on;
             * continuous silence still renews the silent ones within the bound (14: tile 11 was replaced) */
            const s = episode(), r = [...s.closed.keys()][0], sock0 = r.socket;
            s.e.drop(r);
            const rt = r.reconnectTimer != null ? s.e.timers.get(r.reconnectTimer) : undefined;
            if (rt) { s.e.timers.delete(r.reconnectTimer!); rt.fn(); }
            s.e.handshake(r, r.tile!);
            const t = s.tiles[11];
            s.e.ctx.spects.splice(s.e.ctx.spects.indexOf(t), 1); t.closeConnection();
            s.e.LM.addSpect();
            const again = s.e.tiles().filter((x) => x.tile === t.tile);
            const g = S(s.e)._lmTileGroupNow(s.n + 50);
            const kept = r.socket !== sock0 && again.length === 1 && again[0] !== t && S(s.e)._lmGridEpoch === s.epoch && g.at === s.n && g.holdAt === s.due && g.renewAt === s.due + s.k.hold + 1000 && g.since > 0;
            s.run(s.n + 100, s.due + s.k.hold + 16 * s.k.gap);
            const times = s.times();
            check('(33) OP-R09 a tile reconnect and a tile reopened in the grid during the episode: not reset (same epoch, hold and spacing kept)' + tag,
                s.on && kept, JSON.stringify(g));
            check('    ... continuous silence: the silent ones renewed one per gap within the bound (hold + 14 gaps)' + tag,
                times.length === 14 && spaced(times, s.k.gap) && times[13] <= s.due + s.k.hold + 14 * s.k.gap + 100 && s.e.unitOk(), times.map((v) => v - s.due).join());
        }
    }
    /* (34) the Full Map tile queue (Spect#_lmTQPut / Spect._lmTQRun): a tile's socket messages wait in
     * one queue in arrival order and are handled in MessageChannel slices of Spect.LM_TILE_Q_MS (here a
     * fake channel pumped by hand and a fake performance clock, each handled message 2 ms); a unit's
     * message is never queued; each socket's order holds (also the opcodes between world updates);
     * a message that waited LM_TILE_Q_LAG_MS is handled in the current slice; a socket closed (its
     * close, a reconnect, Full Map off) has none of its queued messages handled; LM_TILE_Q_MS 0 is
     * the old path (handled in the socket event) once the queue is empty; LM_TILE_Q_MAX bounds it; a
     * real camera (17) is stamped when it is handled (_lmCamAt). */
    {
        interface PortMock { onmessage: ((ev: { data: number }) => void) | null; }
        const e = mk(), posted: PortMock[] = [], log: string[] = [];
        let clock = 0;
        e.ctx.performance = { now: () => clock };
        e.ctx.MessageChannel = (function (this: { port1: PortMock; port2: { postMessage(): void } }) { const p1: PortMock = { onmessage: null }; this.port1 = p1; this.port2 = { postMessage() { posted.push(p1); } }; }) as unknown as new () => unknown;
        const pump = (n?: number) => { let k = 0; while (posted.length && k < (n || 100)) { k++; posted.shift()!.onmessage!({ data: 0 }); } return k; };
        const K = vm.runInContext('Spect', e.ctx) as SpectStatics, Q = K._lmTQ || { q: [], head: 0, late: 0, dropped: 0, shed: 0, renewed: 0, shedAt: 0 };
        check('(34) the tile queue is on by default (a slice of 2 ms)' + tag, K.LM_TILE_Q_MS === 2, K.LM_TILE_Q_MS);
        K.LM_TILE_Q_MS = 3;
        e.app.setShowFullSpectator();
        const T = e.tiles();
        T.forEach(e.handshake);
        const rec = function (this: SpectMock, m: Record<string, unknown>) { log.push(this.number + ':' + m.tag); clock += 2; };
        T.forEach((t) => { t.onmessage = rec as (m: Record<string, unknown>) => void; });
        const send = (s: SpectMock, tag: string) => (s.socket.onmessage as (ev: { data: ArrayBuffer; tag?: string }) => void)({ data: new ArrayBuffer(1), tag });
        const a = T[0], b = T[1], c = T[2];
        send(a, 'w1'); send(b, 'w1'); send(a, 'cam'); send(b, 'w2'); send(a, 'w2');
        let unitNow = true;
        if (e.unit) { e.unit.onmessage = (function (this: SpectMock, m: Record<string, unknown>) { log.push('unit:' + m.tag); }) as (m: Record<string, unknown>) => void; send(e.unit, 'u'); unitNow = log.join() === 'unit:u'; log.length = 0; }
        const queued = log.length === 0 && posted.length === 1;
        pump(1);
        const slice1 = log.join();
        pump();
        const want = [a.number + ':w1', b.number + ':w1', a.number + ':cam', b.number + ':w2', a.number + ':w2'].join();
        check('(34) tile messages queued, a unit\'s handled at once; a 3 ms slice handles 2 of 2 ms, the rest in the next slices, each socket in order' + tag,
            queued && unitNow && slice1 === want.split(',').slice(0, 2).join() && log.join() === want && posted.length === 0 && Q.q.length === 0, [queued, unitNow, slice1, log.join()].join(' / '));
        log.length = 0;
        /* GQ-R01, the re-audit's probe on these functions: 100 messages that all waited past
         * LM_TILE_Q_LAG_MS, 1 ms each, a 3 ms slice. Before: one slice handled all 100 (100 ms
         * without a yield). Now overdue messages go on past the slice's budget only up to
         * LM_TILE_Q_HARD_MS (8 ms), then the next slice is posted; each socket's order holds */
        const late0 = Q.late, rec1 = function (this: SpectMock, m: Record<string, unknown>) { log.push(this.number + ':' + m.tag); clock += 1; };
        T.forEach((t) => { t.onmessage = rec1 as (m: Record<string, unknown>) => void; });
        for (let k = 0; k < 100; k++) send(T[3 + (k % 6)], 'w' + k);
        clock += 100;
        /* GQ-R05: with the role timing on, every wait and slice reaches clientProfiler.net */
        const waits: number[] = [], sl: Array<[number, number, number]> = [];
        e.ctx.clientProfiler = { netOn: true, net: { tileQWait: (w: number) => waits.push(w), tileQSlice: (d: number, ms: number, late: number) => sl.push([d, ms, late]) } };
        let c0 = clock;
        pump(1);
        const first = log.length, firstMs = clock - c0, firstPosted = posted.length;
        let slices = 1, worst = firstMs;
        while (posted.length && slices < 200) { c0 = clock; pump(1); slices++; worst = Math.max(worst, clock - c0); }
        delete e.ctx.clientProfiler;
        check('    ... GQ-R05 clientProfiler.net: each message\'s wait, each slice\'s depth, ms and overdue count' + tag,
            waits.length === 100 && waits[0] === 100 && sl.length === slices && sl[0][0] === 100 && sl[0][1] === 8 && sl.reduce((n, x) => n + x[2], 0) === Q.late - late0,
            [waits.length, waits[0], sl.length, JSON.stringify(sl[0])].join(' / '));
        const inOrder = T.slice(3, 9).every((t, j) => log.filter((x) => x.startsWith(t.number + ':')).join() === Array.from({ length: 100 }, (_v, k) => k).filter((k) => k % 6 === j).map((k) => t.number + ':w' + k).join());
        check('(34) GQ-R01 100 overdue messages of 1 ms: a slice ends at LM_TILE_Q_HARD_MS (8 ms), the rest in the next slices, each socket in order' + tag,
            K.LM_TILE_Q_HARD_MS === 8 && first === 8 && firstMs <= 8 && firstPosted === 1 && worst <= 8 && log.length === 100 && inOrder && Q.late - late0 > 0 && Q.q.length === 0,
            [first, firstMs, firstPosted, worst, slices, log.length, inOrder, Q.late - late0].join(' / '));
        T.forEach((t) => { t.onmessage = rec as (m: Record<string, unknown>) => void; });
        log.length = 0;
        const d0 = Q.dropped, oldA = a.socket;
        send(c, 'x'); send(a, 'y'); send(c, 'x2');
        e.drop(c);
        a.connect();
        a.onmessage = rec as (m: Record<string, unknown>) => void;
        a.socket.readyState = 1;
        send(a, 'new');
        pump();
        check('    ... a socket closed (its close) or replaced (connect) after its messages were queued: none of them handled, the new socket\'s are' + tag,
            log.join() === a.number + ':new' && Q.dropped - d0 === 3 && oldA !== a.socket, log.join() + ' / ' + (Q.dropped - d0));
        log.length = 0;
        send(b, 'z'); send(T[4], 'z');
        e.app.setShowFullSpectator();
        pump();
        check('    ... Full Map off with messages queued: none handled, queue empty' + tag, log.length === 0 && Q.q.length === 0 && e.tiles().length === 0, log.join());
        e.app.setShowFullSpectator();
        const U = e.tiles();
        U.forEach(e.handshake);
        U.forEach((t) => { t.onmessage = rec as (m: Record<string, unknown>) => void; });
        log.length = 0;
        K.LM_TILE_Q_MS = 0;
        send(U[0], 'off');
        const offNow = log.join() === U[0].number + ':off' && posted.length === 0;
        K.LM_TILE_Q_MS = 3;
        send(U[0], 'q1');
        K.LM_TILE_Q_MS = 0;
        send(U[1], 'q2');
        const keptOrder = log.length === 1;
        pump();
        K.LM_TILE_Q_MS = 3;
        check('    ... LM_TILE_Q_MS 0: handled in the socket event; switched off with messages queued, later ones still wait behind them' + tag,
            offNow && keptOrder && log.join() === [U[0].number + ':off', U[0].number + ':q1', U[1].number + ':q2'].join(), log.join());
        log.length = 0;
        /* GQ-R01 memory backstop: LM_TILE_Q_MAX messages queued renew the tile with the most of them
         * (its socket closed, its queued messages not handled, counted), nothing is handled in the
         * socket event (before: the whole queue at once) */
        const sh0 = Q.shed || 0, rn0 = Q.renewed || 0, s3 = U[3].socket;
        K.LM_TILE_Q_MAX = 3;
        send(U[2], 'm1'); send(U[3], 'm2'); send(U[3], 'm3');
        const none = log.length === 0;
        K.LM_TILE_Q_MAX = 1500;
        send(U[3], 'm4');
        pump();
        check('    ... LM_TILE_Q_MAX messages queued: the tile with the most renewed (socket closed, its 2 queued and a later message not handled), the rest in order' + tag,
            none && s3.closed === true && Q.renewed - rn0 === 1 && Q.shed - sh0 === 2 && log.join() === U[2].number + ':m1', [none, s3.closed, Q.renewed - rn0, Q.shed - sh0, log.join()].join(' / '));
        e.drop(U[3]);
        log.length = 0;
        /* GQ-R01 overload: the oldest queued message waited LM_TILE_Q_SHED_MS (1 s, the age at which a
         * source stops being drawn): the next slice renews the tile with the most queued (ties: the
         * first in the queue); at most one per LM_TILE_RENEW_GAP_MS, the others catch up in bounded
         * slices */
        const sh1 = Q.shed, rn1 = Q.renewed, s7 = U[7].socket;
        for (let k = 0; k < 7; k++) { send(U[7], 'b' + k); if (k < 6) send(U[6], 'a' + k); }
        clock += 1000;
        pump(1);
        const after1 = log.length, renewedOne = s7.closed === true && Q.renewed - rn1 === 1 && Q.shed - sh1 === 7;
        pump();
        check('    ... a message 1 s in the queue: the tile with the most queued renewed, the other one handled in order in 8 ms slices, no second renewal within the gap' + tag,
            renewedOne && after1 === 4 && Q.renewed - rn1 === 1 && U[6].socket.closed !== true && log.join() === [0, 1, 2, 3, 4, 5].map((k) => U[6].number + ':a' + k).join(),
            [renewedOne, after1, Q.renewed - rn1, Q.shed - sh1, log.join()].join(' / '));
        e.drop(U[7]);
        log.length = 0;
        const r = U[5];
        delete r.onmessage;
        r.protocolKey = null;
        r._lmCamAt = 0;
        const cam = new DataView(new ArrayBuffer(13));
        cam.setUint8(0, 17); cam.setFloat32(1, 1200, true); cam.setFloat32(5, -800, true); cam.setFloat32(9, 0.3, true);
        r.socket.onmessage!({ data: cam.buffer });
        const before = r._lmCamAt;
        /* GQ-R02: it waits 50 ms in the queue; its stamp is when the socket delivered it (the
         * observation: the protocol has no server time), not when it was handled */
        clock += 50;
        pump();
        const camAge = Date.now() - r._lmCamAt;
        check('    ... a real camera (17): not applied while queued, applied when handled, stamped with its receive time (GQ-R02: 50 ms in the queue)' + tag,
            before === 0 && r._lmCamAt > 0 && camAge >= 50 && camAge < 80 && r.viewX === 1200 && r.viewY === -800, [before, camAge, r.viewX].join());
        /* #75: all-stale queue records (no live best): _lmTQShed returns false cleanly, drops stale
         * during shed itself (not later drain), and does not discard a live delta arriving afterward */
        log.length = 0;
        const staleSock = U[0].socket, stSh0 = Q.shed, stRn0 = Q.renewed, stDrop0 = Q.dropped;
        U[0].socket = { readyState: 1, send() {}, close() {} } as unknown as SocketMock; U[0].connectionGeneration = (U[0].connectionGeneration || 0) + 1;
        Q.q.push(U[0], staleSock, (U[0].connectionGeneration - 1), { data: new ArrayBuffer(1), tag: 'stale1' }, clock);
        Q.q.push(U[0], staleSock, (U[0].connectionGeneration - 1), { data: new ArrayBuffer(1), tag: 'stale2' }, clock);
        const shedNone = K._lmTQShed!(clock, true);
        const dropAtShed = Q.dropped - stDrop0, emptyAtShed = Q.q.length === Q.head;
        send(U[1], 'liveAfterStale');
        pump();
        check('    ... #75 all-stale queue records: _lmTQShed drops stale at shed (false), live delta preserved in order' + tag,
            shedNone === false && dropAtShed === 2 && emptyAtShed && Q.shed === stSh0 && Q.renewed === stRn0 && Q.dropped - stDrop0 === 2 &&
            U[0]._lmTQShut === null && log.join() === U[1].number + ':liveAfterStale',
            [shedNone, dropAtShed, emptyAtShed, Q.shed - stSh0, Q.renewed - stRn0, Q.dropped - stDrop0, U[0]._lmTQShut, log.join()].join(' / '));
        /* #75: obsolete backlog must be compacted BEFORE cap/age thresholds and renewal, with nonzero
         * Q.head too: mixed old+live below cap or with only young live fails to false-renew healthy
         * tiles, while obsolete + live at exact LM_TILE_Q_MAX renews genuine overload cleanly */
        log.length = 0; posted.length = 0;
        clock += K.LM_TILE_RENEW_GAP_MS + 1;
        K.LM_TILE_Q_MAX = 100;
        const mixSh0 = Q.shed, mixRn0 = Q.renewed;
        U[5].onmessage = rec as (m: Record<string, unknown>) => void;
        send(U[5], 'h1'); send(U[5], 'h2');
        for (let k = 0; k < 5; k++) Q.q.push(U[0], staleSock, (U[0].connectionGeneration - 1), { data: new ArrayBuffer(1), tag: 'mixSt' + k }, clock);
        send(U[1], 'healthyCap');
        pump(1); /* consumes h1 + h2 (4 ms > 3 ms budget), leaving nonzero Q.head pointing at mixSt0 */
        K.LM_TILE_Q_MAX = 5;
        const nzHead = Q.head > 0;
        const forceDrop0 = Q.dropped;
        const falseForce = K._lmTQShed!(clock, true); /* 5 obsolete dropped at shed, 1 live < cap 5 */
        const forceDrop = Q.dropped - forceDrop0;
        for (let k = 0; k < 2; k++) Q.q.push(U[0], staleSock, (U[0].connectionGeneration - 1), { data: new ArrayBuffer(1), tag: 'ageSt' + k }, clock - 1500);
        Q.q.splice(Q.head, 0, U[0], staleSock, (U[0].connectionGeneration - 1), { data: new ArrayBuffer(1), tag: 'ageHead' }, clock - 1500);
        const ageDrop0 = Q.dropped;
        const falseAge = K._lmTQShed!(clock, false); /* 3 obsolete dropped at shed, oldest remaining is live healthyCap (age 4 ms < 1000) */
        const ageDrop = Q.dropped - ageDrop0;
        const mixShDelta = Q.shed - mixSh0, mixRnDelta = Q.renewed - mixRn0;
        const healthyAlive = U[1].socket.closed !== true && !U[1]._lmTQShut;
        pump();
        const mixOrderOk = log.join() === [U[5].number + ':h1', U[5].number + ':h2', U[1].number + ':healthyCap'].join();
        log.length = 0;
        /* Equality at cap with nonzero Q.head: pref1/2 handled -> Q.head = 10 -> 2 obsolete + 5 live (3 on U[5], 2 on U[6]) */
        K.LM_TILE_Q_MAX = 100;
        U[0].onmessage = rec as (m: Record<string, unknown>) => void;
        send(U[1], 'pref1'); send(U[1], 'pref2');
        const ovSh0 = Q.shed, ovRn0 = Q.renewed, ovDrop0 = Q.dropped;
        Q.q.push(U[0], staleSock, (U[0].connectionGeneration - 1), { data: new ArrayBuffer(1), tag: 'eqSt0' }, clock);
        send(U[5], 'ov0'); send(U[6], 'b0');
        Q.q.push(U[0], staleSock, (U[0].connectionGeneration - 1), { data: new ArrayBuffer(1), tag: 'eqSt1' }, clock);
        send(U[5], 'ov1'); send(U[6], 'b1'); send(U[5], 'ov2');
        pump(1); /* consumes pref1 + pref2 -> Q.head === 10; remaining at Q.head: 2 obsolete + 5 live === cap */
        K.LM_TILE_Q_MAX = 5;
        const ovNzHead = Q.head > 0;
        const eqCapRenew = K._lmTQShed!(clock, true);
        K.LM_TILE_Q_MAX = 1500;
        const s5 = U[5].socket;
        pump();
        check('    ... #75 mixed obsolete+live backlog (force, overdue age, nonzero Q.head, equality at cap): healthy tiles unrenewed; exact cap overload renews most-queued' + tag,
            nzHead && falseForce === false && forceDrop === 5 && falseAge === false && ageDrop === 3 && healthyAlive && mixOrderOk && mixShDelta === 0 && mixRnDelta === 0 &&
            ovNzHead && eqCapRenew === true && s5.closed === true && U[6].socket.closed !== true && Q.renewed - ovRn0 === 1 && Q.shed - ovSh0 === 3 && Q.dropped - ovDrop0 === 2 &&
            log.join() === [U[1].number + ':pref1', U[1].number + ':pref2', U[6].number + ':b0', U[6].number + ':b1'].join(),
            JSON.stringify({ nzHead, falseForce, forceDrop, falseAge, ageDrop, healthyAlive, mixOrderOk, mixShDelta, mixRnDelta, ovNzHead, eqCapRenew, s5Closed: s5.closed, u6Closed: U[6].socket.closed, ovRn: Q.renewed - ovRn0, ovSh: Q.shed - ovSh0, ovDrop: Q.dropped - ovDrop0, log: log.join() }));
        e.drop(U[5]);
        Q.shedAt = 0;
        /* #75: verified fresh passive tile shed before onclose (even if sock.close throws) must cease
         * _lmFeedOk / _lmCoverageOk / lmSrcContributes / lmFullMapHealth calibrated/covers/contributes immediately;
         * new socket via resetConnectionState clears _lmTQShut and waits for _lmWorldAt > 0 */
        const tShed = U[2], tKeep = U[4];
        const prepTile = (t: SpectMock) => {
            t.mapOffsetFixed = true; t._lmOriSet('VERIFIED');
            t._lmCamAt = Date.now(); t._lmWorldAt = Date.now(); t.integrity = true; t._openedAt = Date.now();
        };
        prepTile(tShed); prepTile(tKeep);
        e.LM._lmLastWorldUpdate = Date.now(); e.LM.mapOffsetFixed = true;
        const preContrib = e.ctx.lmSrcContributes(tShed, Date.now()) && tShed._lmCoverageOk(Date.now()) && tShed._lmFeedOk();
        const oldShedSock = tShed.socket;
        oldShedSock.close = () => { throw new Error('close threw'); };
        K.LM_TILE_Q_MAX = 2;
        tShed.socket.onmessage!({ data: new ArrayBuffer(1), tag: 'ov1' } as unknown as { data: ArrayBuffer | Uint8Array });
        tShed.socket.onmessage!({ data: new ArrayBuffer(1), tag: 'ov2' } as unknown as { data: ArrayBuffer | Uint8Array });
        K.LM_TILE_Q_MAX = 1500;
        tShed.socket.onmessage!({ data: new ArrayBuffer(1), tag: 'lateDrop' } as unknown as { data: ArrayBuffer | Uint8Array });
        const shutSet = tShed._lmTQShut === oldShedSock;
        const hMid = e.ctx.lmFullMapHealth().perTile;
        const pMidShed = hMid.find((x) => x.number === tShed.number)!;
        const pMidKeep = hMid.find((x) => x.number === tKeep.number)!;
        const midStop = tShed._lmFeedOk() === false && tShed._lmCoverageOk(Date.now()) === false &&
            e.ctx.lmSrcContributes(tShed, Date.now()) === false &&
            pMidShed.calibrated === false && pMidShed.covers === false && pMidShed.contributes === false &&
            pMidKeep.calibrated === true && pMidKeep.covers === true && pMidKeep.contributes === true;
        const prevOldShutCheck = (() => { tShed.socket = { readyState: 1, send() {}, close() {} } as unknown as SocketMock; const ok = tShed._lmFeedOk(); tShed.socket = oldShedSock; return ok; })();
        tShed.resetConnectionState();
        const afterResetNull = tShed._lmTQShut === null && tShed._lmWorldStamp() === 0;
        tShed.connect(); e.handshake(tShed, tShed.tile!); tShed.mapOffsetFixed = true; tShed._lmOriSet('VERIFIED'); tShed._lmCamAt = Date.now();
        const beforeWorld = e.ctx.lmSrcContributes(tShed, Date.now()) === false && tShed._lmFeedOk() === true;
        tShed._lmWorldAt = Date.now();
        const afterWorld = e.ctx.lmSrcContributes(tShed, Date.now()) === true;
        pump();
        check('    ... #75 shed tile (sock.close throws, pre-onclose): _lmFeedOk/_lmCoverageOk/lmSrcContributes/health false at once; sibling ok; reset clears _lmTQShut and awaits first world packet' + tag,
            preContrib && shutSet && midStop && prevOldShutCheck && afterResetNull && beforeWorld && afterWorld,
            JSON.stringify({ preContrib, shutSet, midStop, prevOldShutCheck, afterResetNull, beforeWorld, afterWorld, pMidShed, pMidKeep }));
        e.app.setShowFullSpectator();
    }
    /* (35) plan 12B: a spectator's _lmTileState has one writer, Spect#_lmTileTo, and the table
     * Spect._lmTileTable. Every step of the scenes (1)-(34) above (stall renewal, failed and its slow
     * retry, 114 / 85, private server, replay, group delay, tile queue, server change, Full Map off /
     * on) is a row; the states written are the table's and equal what lmFullMapHealth reads; a stopped
     * one has no socket. An illegal step is counted (lmCounters illegalTileSteps) and still applied.
     * The one write is the set of its lmStateTable (Spect._lmTileSteps, STATE-2), which only
     * _lmTileTo steps through. */
    {
        envs.forEach((x: { rec: ReturnType<typeof LC.attach> }) => lcReps.push(x.rec.report('ingamespect 11' + tag)));
        const names = ['connecting', 'stalled', 'calibrating', 'moving', 'live', 'failed', 'refused', 'captcha'];
        const cls = (e: { ctx: RealCtxMock }) => vm.runInContext('typeof Spect === "function" ? Spect : null', e.ctx) as (SpectStatics | null);
        const illegal = envs.map((e: { ctx: RealCtxMock }) => { const C = cls(e); return C && typeof C.prototype._lmTileTo === 'function' && typeof C._lmTileIllegal === 'number' ? C._lmTileIllegal : -1; });
        check('(35) plan 12B: every tile state step of (1)-(34) is a row of Spect._lmTileTable, none illegal' + tag,
            envs.length > 20 && illegal.every((n) => n === 0), illegal.filter((n) => n !== 0).join() + ' ' + envs.map((e: { ctx: RealCtxMock }) => ((cls(e) || {}) as { _lmTileIllegalLast?: string })._lmTileIllegalLast).filter(Boolean).join(' / '));
        let bad = '';
        for (const e of envs) {
            const h = e.ctx.lmFullMapHealth();
            for (const s of e.ctx.spects) {
                if (s.player) continue;
                const p = h.perTile.find((x) => x.number === s.number);
                const st = s._lmTileState!, stopped = st === 'failed' || st === 'refused' || st === 'captcha';
                if (!names.includes(st) || (p && p.state !== st) || (stopped && s.socket)) bad += s.number + ':' + st + '/' + (p && p.state) + ' ';
            }
        }
        check('    ... the states written are the table\'s, equal lmFullMapHealth\'s, a stopped one has no socket' + tag, !bad, bad);
        const spectSrc = _lmReadSource(_lmResolvePath('ogario/' + ('spect.js')));
        check('    ... spect.js writes _lmTileState only in _lmTileTo' + tag, spectSrc.split(/\._lmTileState\s*=[^=]/).length - 1 === 1 && spectSrc.indexOf('sp._lmTileState = next;') > 0);
        const e = mk(), C = cls(e), cnt: Record<string, number> = {};
        e.ctx.lmCounters = { n: cnt, inc(n: string) { cnt[n] = (cnt[n] || 0) + 1; } };
        e.app.setShowFullSpectator();
        const t = e.tiles()[0];
        const okStep = t && t._lmTileTo('failed', 'retries over', 'r') && t._lmTileTo('connecting', 'connect', '');
        const ill = t && t._lmTileTo('captcha', 'retries over');
        const fromStop = t && t._lmTileTo('live', 'view');
        check('    ... an illegal step (connecting > captcha by retries over, captcha > live by view) is counted and still applied' + tag,
            okStep === true && ill === true && fromStop === true && !!t && t._lmTileState === 'live' && !!C && C._lmTileIllegal === 2 && cnt.illegalTileSteps === 2 &&
            /captcha > live \(view\)/.test(C._lmTileIllegalLast || '') && t._lmTileWhy === 'view', [C && C._lmTileIllegal, cnt.illegalTileSteps, C && C._lmTileIllegalLast].join());
        e.app.setShowFullSpectator();
    }
}

/* 12. playing with Full Map, the real ogario/spect.js, without and with a live multibox unit: on
 * before Play it keeps the same tiles and sockets (no close, no new socket, no calibration again)
 * through the spawn, the border packets after it, a death and the respawn; the follow / free switch
 * leaves the tiles alone; turned on and off while alive it opens and closes only its tiles; the
 * in-game spectator ends with its socket at the spawn, not at the request; the connection's own
 * flush (server change, lost socket: flushSpecsData) closes everything */
for (const withUnit of [false, true]) {
    const tag = withUnit ? ' (with a live unit)' : ' (no unit)';
    const mk = () => {
        const e = realEnv();
        e.ctx.ogario = e.LM;
        vm.runInContext('Object.assign(application, {' + mbMethods[2][1] + '});', e.ctx);
        let unit: SpectMock | null = null;
        if (withUnit) {
            e.ctx.addBox(); unit = e.ctx.spects[0]; unit.socket.readyState = 1; unit.active = true; LC.put(e.ctx.lmMbPlayers, unit);
            e.LM.multiBoxPlayerExists = true;
        }
        const tiles = () => e.ctx.spects.filter((s) => !s.player && s.tile != null);
        const ingame = () => e.ctx.spects.filter((s) => !s.player && s.tile == null);
        const unitOk = () => !unit || (e.ctx.spects.includes(unit) && !unit.socket.closed && !unit.closedByUser);
        const spawn = () => { e.LM.sendNick('me'); e.LM.play = true; e.LM._lmSpawnEndsSpectate(); };
        const die = () => { e.LM.play = false; };
        return Object.assign(e, { unit, tiles, ingame, unitOk, spawn, die });
    };
    {
        const e = mk();
        e.app.setShowFullSpectator();
        e.tiles().forEach(e.handshake);
        e.tiles().forEach((t) => { t._lmOri = 'VERIFIED'; });
        const grid = e.tiles(), socks = grid.map((t) => t.socket), n0 = e.sockets.length;
        const timers0 = grid.map((t) => t.staticPositionController), offs = grid.map((t) => t.mapOffsetX + ',' + t.mapOffsetY);
        const same = () => e.tiles().length === 15 && e.tiles().every((t, i) => t === grid[i] && t.socket === socks[i] && !t.closedByUser && !t.socket.closed &&
            t.staticPositionController === timers0[i] && timers0[i] != null && e.timers.has(timers0[i]!) && t._lmOri === 'VERIFIED' && t.mapOffsetX + ',' + t.mapOffsetY === offs[i]) && e.sockets.length === n0;
        e.LM.sendNick('me');
        check('(1) Play pressed with Full Map on: the same 15 tiles, sockets, tile senders and calibration' + tag, same() && e.ctx.lmSpecMode === 'full' && e.unitOk());
        e.LM.play = true; e.LM._lmSpawnEndsSpectate();
        e.LM.addSpect(); e.LM.addSpect();
        check('(2) spawned, then the border packets: still the same tiles, nothing opened or closed' + tag, same() && e.ctx.fullSpectator === true && e.unitOk(), e.sockets.length - n0);
        const sent = grid.map((t) => t.socket.sent), free = grid.map((t) => t.isFreeSpectate);
        e.app.changeSpectatorMode();
        check('(3) the follow / free switch while playing: no tile changed or sent anything' + tag, grid.every((t, i) => t.isFreeSpectate === free[i] && t.socket.sent === sent[i]) && same());
        e.die();
        check('(4) death: the tiles stay' + tag, same());
        e.spawn(); e.LM.addSpect();
        check('(5) respawn: the same tiles again' + tag, same() && e.ctx.lmSpecMode === 'full' && e.unitOk());
        e.LM.flushSpecsData();
        check('(6) server change / lost main socket (flushSpecsData): every socket and timer closed, the unit too' + tag, e.open() === 0 && e.ctx.spects.length === 0 && e.timers.size === 0 &&
            grid.every((t) => t.closedByUser), e.open() + ' / ' + e.timers.size);
        e.LM.addSpect();
        check('    ... the mode stays on: the next server\'s border opens a new grid' + tag, e.ctx.lmSpecMode === 'full' && e.tiles().length === 15 && e.tiles().every((t) => !grid.includes(t)));
    }
    {
        const e = mk();
        e.LM.play = true;
        e.app.setShowFullSpectator();
        check('(7) Full Map turned on while alive: 15 tiles, still playing' + tag, e.tiles().length === 15 && e.LM.play === true && !e.ctx.toasts && e.unitOk());
        const grid = e.tiles();
        e.app.setFullSpectator();
        check('(8) Full Map turned off while alive: only the tiles closed, the player untouched' + tag, e.tiles().length === 0 && grid.every((t) => t.closedByUser) && e.LM.play === true &&
            !e.LM.isSpectateEnabled && e.open() === (withUnit ? 1 : 0) && e.unitOk() && !!e.LM.multiBoxPlayerExists === withUnit);
    }
    {
        const e = mk();
        e.app.setShowIngameSpectator();
        const ig = e.ingame()[0];
        ig.socket.readyState = 1; ig.socket.onopen!();
        const igs = ig.socket;
        e.LM.sendNick('me');
        check('(9) in-game spectator, Play pressed: kept until the player is in' + tag, e.ingame()[0] === ig && !ig.closedByUser && e.ctx.lmSpecMode === 'ingame');
        e.LM.play = true; e.LM._lmSpawnEndsSpectate();
        check('(10) spawned: the in-game spectator closed with its socket, mode off' + tag, ig.closedByUser && igs.closed && e.ingame().length === 0 &&
            e.ctx.lmSpecMode === 'off' && !e.ctx.ingameSpectator && e.unitOk());
        e.app.setShowIngameSpectator();
        check('    ... the next toggle opens it again' + tag, e.ingame().length === 1 && e.ingame()[0] !== ig && e.ctx.lmSpecMode === 'ingame');
    }
}
/* the handlers that make the player's first cell all end the spectate modes there (_lmSpawnEndsSpectate,
 * where the in-game spectator ends); conn: a protocol adapter's connection (#80 A6, engine/core/protocols/) */
{
    const sites = src.split('\n').map((l, i, a) => /^\s*(this|self|conn)\.play = true;$/.test(l) ? a[i + 1] : null).filter((l): l is string => l !== null);
    check('every spawn handler (play = true) calls _lmSpawnEndsSpectate next', sites.length >= 4 && sites.every((l) => /_lmSpawnEndsSpectate\(\)/.test(l)), sites.length);
    const death = block('        onPlayerDeath() {'), sp = block('        onPlayerSpawn() {');
    check('onPlayerDeath and onPlayerSpawn close no spectator', !!death && !!sp && ![death, sp].some((b) => /_lmSpecSetMode|flushSpecsData|closeConnection/.test(b)));
}
/* 23. multibox and Full Map together, with the real ogario/spect.js and the real multibox start / switch /
 * stop: starting multibox keeps the tile sockets and controls the new unit by its own number (16 while
 * the tiles hold 1-15) from its first spawn (here its focus is set as beforecalculation sets it); Full Map off / on while multibox runs keeps the unit, its number and the focus;
 * multibox off (LM._lmMbStop) closes the unit only; a unit the server closes or one that cannot be
 * opened leaves the main session as it was. getActiveSpect / lmMultiboxControlledPlayer / lmActiveUnit
 * are the real ones. */
{
    const fns = ['function getActiveSpect(', 'function lmMultiboxControlledPlayer(', 'function lmActiveUnit('].map((m) => block(m));
    if (fns.some((f) => !f)) check('23. getActiveSpect / lmMultiboxControlledPlayer / lmActiveUnit found', false);
    const mk = (o?: { mainAlive?: boolean }) => {
        o = o || {};
        const e = realEnv();
        const c = e.ctx;
        Object.assign(c, { ogarcopythelb: {}, core: null, played: 0 });
        c.play = () => { c.played++; };
        vm.runInContext('Object.assign(application, {' + mbMethods.map((m) => m[1]).join(',\n') + '}); application.hideMenu = function () {};' +
            'application.cacheCustomSkin = function () {};\n' + fns.filter(Boolean).join('\n'), c);
        e.LM.play = o.mainAlive !== false; e.LM.playerCells = [];
        const tiles = () => c.spects.filter((s) => !s.player && s.tile != null);
        const units = () => c.spects.filter((s) => s.player);
        const sockOf = (list: SpectMock[]) => list.map((s) => s.socket);
        const same = (list: SpectMock[], socks: SocketMock[]) => list.length === socks.length && tiles().length === list.length && tiles().every((t, i) => t === list[i] && t.socket === socks[i] && !t.closedByUser && !t.socket.closed);
        return Object.assign(e, { tiles, units, sockOf, same, focus: () => c.multiboxPlayerEnabled || 0 });
    };
    for (const mainAlive of [true, false]) {
        const tag = mainAlive ? ' (main player alive)' : ' (main player in the menu)';
        const e = mk({ mainAlive });
        e.app.setShowFullSpectator();
        e.tiles().forEach(e.handshake);
        const grid = e.tiles(), socks = e.sockOf(grid), n0 = e.sockets.length;
        e.app.multiboxchange();
        const unit = e.units()[0];
        check('23. multibox start with Full Map on: the same 15 tile objects and sockets, none closed, Full Map on' + tag, grid.length === 15 && e.same(grid, socks) &&
            e.ctx.lmSpecMode === 'full' && e.ctx.fullSpectator === true);
        check('    ... the main player controlled until the first spawn of the unit' + tag, e.focus() === 0);
        if (unit) e.ctx.lmSetMbUnit(unit.number);
        check('    ... one unit with one new socket, numbered after the tiles, controlled' + tag, e.units().length === 1 && e.sockets.length === n0 + 1 && !!unit && unit.number === 16 &&
            grid.every((t) => t.number !== unit.number) && e.focus() === unit.number && e.ctx.lmMultiboxControlledPlayer() === 2 &&
            e.ctx.getActiveSpect(unit.number) === unit && e.LM.multiBoxPlayerExists === true, unit && unit.number + ' focus ' + e.focus());
        check('    ... a tile number is never the controlled unit (getActiveSpect)' + tag, grid.every((t) => e.ctx.getActiveSpect(t.number) === null));
        check('    ... the main player is spawned only from the menu' + tag, e.ctx.played === (mainAlive ? 0 : 1), e.ctx.played);
        unit.socket.readyState = 1; unit.active = true; LC.put(e.ctx.lmMbPlayers, unit);
        const au = e.ctx.lmActiveUnit();
        check('    ... lmActiveUnit is the unit, by its number' + tag, !!au && au.index === 1 && au.number === unit.number, au && JSON.stringify({ index: au.index, number: au.number }));
        /* Full Map off and on while multibox runs */
        e.app.setShowFullSpectator();
        check('    ... Full Map off with multibox running: the tiles close, the unit, its socket, number and focus stay' + tag, e.tiles().length === 0 && grid.every((t) => t.closedByUser) &&
            e.units().length === 1 && e.units()[0] === unit && !unit.socket.closed && !unit.closedByUser && unit.number === 16 && e.focus() === 16 && e.LM.multiBoxPlayerExists === true);
        e.app.setShowFullSpectator(); e.LM.addSpect();
        const grid2 = e.tiles();
        check('    ... Full Map on again: 15 new tiles beside it (the unit not counted as a tile), unit and focus kept' + tag, grid2.length === 15 &&
            e.ctx.spects.filter((s) => !s.player).length === 15 && e.units().length === 1 && e.units()[0] === unit && !unit.socket.closed && unit.number === 16 && e.focus() === 16 &&
            /* GP-11: the lowest free numbers (the closed grid's 1-15), never the unit's */
            grid2.map((t) => t.number).sort((a, b) => a - b).join() === Array.from({ length: 15 }, (_, i) => i + 1).join(), grid2.map((t) => t.number).join());
        grid2.forEach(e.handshake);
        const socks2 = e.sockOf(grid2);
        /* the unit's orientation not verified yet: when the main player lives, the switch key to
         * it is a choice that waits (handoff 2026-11-28 section 2); when P1 is in the menu, Tab
         * stays on the living unit instead of spawning dead P1 (#106) */
        const pendSeen: number[] = [];
        e.app.multiboxchange(); pendSeen.push(e.focus());
        e.app.multiboxchange(); pendSeen.push(e.focus());
        check('    ... the unit not verified: the switch keys to P1, then to the unit wait (P1 controlled, the unit pending), the tiles untouched' + tag,
            pendSeen.join() === (mainAlive ? '0,0' : '16,16') && (mainAlive ? pendOf(e.ctx) === unit : !pendOf(e.ctx)) &&
                e.ctx.lmMultiboxControlledPlayer() === (mainAlive ? 1 : 2) && e.ctx.played === (mainAlive ? 0 : 1) && e.same(grid2, socks2),
            pendSeen.join());
        unit._lmOwn = [{ x: 0, y: 0, size: 60, targetSize: 60, spectator: unit.number }];
        unit.mapOffsetFixed = true; unit._lmOri = 'VERIFIED';
        unit.beforecalculation();
        check('    ... its orientation verified: the unit takes the control' + tag, e.focus() === 16 && !pendOf(e.ctx) && e.ctx.lmMultiboxControlledPlayer() === 2, e.focus());
        /* switch back and forth: the tiles are untouched; dead P1 is skipped (#106) */
        const seen: number[] = [];
        e.app.multiboxchange(); seen.push(e.focus());
        e.app.multiboxchange(); seen.push(e.focus());
        e.app.multiboxback(); seen.push(e.focus());
        e.app.multiboxback(); seen.push(e.focus());
        check('    ... switch / back: main and unit only, the tiles untouched, no second unit' + tag,
            seen.join() === (mainAlive ? '0,16,0,16' : '16,16,16,16') && e.units().length === 1 &&
                e.ctx.played === (mainAlive ? 0 : 1) && e.same(grid2, socks2),
            seen.join());
        /* multibox off: the unit only */
        const menus = e.ctx.menuShown || 0;
        const closed = e.LM._lmMbStop();
        check('    ... multibox off: the unit closed and removed, the 15 tiles kept (same sockets), Full Map on, focus on the main player' + tag, closed === 1 && unit.closedByUser &&
            unit.socket === null && e.units().length === 0 && e.same(grid2, socks2) && e.ctx.lmSpecMode === 'full' && e.focus() === 0 && e.LM.multiBoxPlayerExists === false &&
            e.ctx.lmMultiboxControlledPlayer() === 1);
        check('    ... the menu opens only when the main player is not in a game' + tag, (e.ctx.menuShown || 0) - menus === (mainAlive ? 0 : 1), (e.ctx.menuShown || 0) - menus);
        e.LM._lmMbStop();
        check('    ... multibox off again: nothing more closes' + tag, e.same(grid2, socks2));
        /* start again: a new unit, numbered after everything open now */
        e.app.multiboxback();
        const unit2 = e.units()[0];
        const top = Math.max.apply(null, grid2.map((t) => t.number));
        check('    ... multibox started again (back key): a new unit, number max + 1, controlled from its first spawn, the tiles kept' + tag, !!unit2 && unit2 !== unit && unit2.number === top + 1 &&
            e.focus() === 0 && e.same(grid2, socks2), unit2 && unit2.number);
    }
    /* unit first, Full Map after: unit 1, tiles 2-16; the unit stays controlled */
    {
        const e = mk();
        e.app.multiboxchange();
        const unit = e.units()[0];
        if (unit) e.ctx.lmSetMbUnit(unit.number); /* its first spawn */
        e.app.setShowFullSpectator(); e.LM.addSpect();
        check('23. unit first, Full Map after: unit 1 controlled, tiles 2-16 (numbering independent of the roles)', !!unit && unit.number === 1 && e.focus() === 1 &&
            e.tiles().map((t) => t.number).sort((a, b) => a - b).join() === Array.from({ length: 15 }, (_, i) => i + 2).join() && e.ctx.lmMultiboxControlledPlayer() === 2);
        e.app.setShowFullSpectator();
        check('    ... Full Map off: only the tiles close, unit 1 and its focus stay', e.tiles().length === 0 && e.units()[0] === unit && !unit.closedByUser && e.focus() === 1);
    }
    /* GP-11 (gameplay-quality handoff 2026-11-30 section 11): a long session's churn. A unit started with
     * Full Map on, Full Map off / on, multibox off, again and again: each connection's number was max + 1
     * of the open ones, so the unit above the tiles pushed the next grid above it and the next unit above
     * that (31 more a round); every per-connection table (_lmMbFeed, the hide step's buckets, the ghost
     * counts) is as long as the highest number. Numbers stay within the connections open at once, never
     * one still open or one with observations left (lmObsOfSource) */
    {
        const e = mk();
        e.app.setShowFullSpectator(); e.LM.addSpect();
        e.tiles().forEach(e.handshake);
        let top = 0, dup = 0;
        for (let k = 0; k < 8; k++) {
            e.app.multiboxchange();
            e.app.setShowFullSpectator(); e.app.setShowFullSpectator(); e.LM.addSpect();
            e.tiles().forEach(e.handshake);
            const ns = e.ctx.spects.map((s) => s.number);
            top = Math.max(top, ...ns);
            if (new Set(ns).size !== ns.length) dup++;
            e.LM._lmMbStop();
        }
        check('GP-11: 8 rounds of a unit with Full Map off / on and multibox off: numbers within the 16 open at once, none twice', top <= 16 && dup === 0 && e.tiles().length === 15, 'highest ' + top + ', rounds with a number twice ' + dup);
        /* the per-source index cut out of ogario.v4.js (mb-food-dedup.js) */
        const obsSrc = ['function lmObsTrack(', 'function lmObsUntrack(', 'function lmObsOfSource('].map((m) => block(m));
        if (obsSrc.every(Boolean)) vm.runInContext('var _lmSrcObs = new Map();\n' + obsSrc.join('\n'), e.ctx);
        const held = typeof e.ctx.lmObsTrack === 'function' ? { spectator: 1, _lmRawId: 7 } : null;
        e.app.setShowFullSpectator();
        if (held) e.ctx.lmObsTrack!(held, 1);
        e.app.setShowFullSpectator(); e.LM.addSpect();
        const ns2 = e.tiles().map((t) => t.number);
        check('    ... a number whose observations are still listed (lmObsTrack) is not given again', !!held && ns2.length === 15 && ns2.indexOf(1) === -1 && Math.max(...ns2) === 16, ns2.join());
        if (held) e.ctx.lmObsUntrack!(held);
    }
    /* the in-game spectator ends when multibox starts (a mode change; real spect.js) */
    {
        const e = mk();
        e.app.setShowIngameSpectator();
        const ig = e.ctx.spects.filter((s) => !s.player)[0];
        e.app.multiboxchange();
        const unit = e.units()[0];
        check('23. in-game spectator on, multibox start: the spectator closed, mode off, the unit opened (controlled from its first spawn)', !!ig && ig.closedByUser && e.ctx.lmSpecMode === 'off' &&
            !e.ctx.ingameSpectator && e.ctx.spects.length === 1 && !!unit && e.focus() === 0);
    }
    /* 23b. the first spawn of a new unit waits for its place on the map (the real Spect._lmSpawnHold:
     * orientation not verified, up to LM_MB_SPAWN_HOLD_MS); a choice made by the switch keys
     * meanwhile wins when it goes through (it took the focus back: P1 controlled, rings on the unit).
     * The hold running out is no proof of the orientation: the focus waits until it is verified
     * (_lmFocusWait), unless the player chose the unit himself. */
    {
        const start = (o?: { mainAlive?: boolean }) => {
            const e = mk(o);
            e.app.multiboxchange();
            const unit = e.units()[0];
            unit.active = true; LC.put(e.ctx.lmMbPlayers, unit); unit._lmOwn = [{ x: 0, y: 0, size: 60, targetSize: 60, spectator: unit.number }];
            unit.beforecalculation();
            const heldFocus = e.focus(), wasHeld = !unit._lmSpawnedOnce && !unit.transformReady();
            /* the hold runs out (3 s): it goes on unverified */
            const go = () => { unit._lmSpawnSeenAt! -= 4000; unit.beforecalculation(); return e.focus(); };
            /* later its orientation is verified (its place on the map known) */
            const verify = () => { unit.mapOffsetFixed = true; unit._lmOri = 'VERIFIED'; unit.beforecalculation(); return e.focus(); };
            return Object.assign(e, { unit, heldFocus, wasHeld, go, verify });
        };
        let e = start();
        check('23b. multibox start, the unit\'s first spawn held (no place on the map yet): P1 controlled meanwhile', !!e.unit && e.wasHeld && e.heldFocus === 0, e.heldFocus);
        check('    ... no choice made: the hold runs out unverified, P1 stays controlled (a timeout is no verified place)', e.go() === 0 && e.unit._lmSpawnedOnce === true &&
            e.unit._lmFocusWait === 1, e.focus());
        check('    ... its orientation verified afterwards: the unit takes the focus then', e.verify() === e.unit.number && !e.unit._lmFocusWait, e.focus());
        e = start();
        e.go();
        e.app.multiboxchange(); e.app.multiboxchange();
        check('    ... P1 chosen again (switch key twice) after the hold ran out: P1 stays controlled when the unit is verified', e.verify() === 0, e.focus());
        e = start();
        e.go();
        e.unit.terminate();
        check('    ... the unit dies before it is verified: the waiting focus goes with its life', !e.unit._lmFocusWait && e.focus() === 0, e.focus());
        e = start();
        e.app.multiboxchange(); e.app.multiboxchange();
        check('    ... switch key to the unit and back to P1 during the hold: P1 stays controlled when it runs out', e.go() === 0 && e.unit._lmSpawnedOnce === true &&
            e.ctx.lmMultiboxControlledPlayer() === 1, e.focus());
        e.app.multiboxchange();
        check('    ... the switch key afterwards, the unit still not verified: the choice waits (P1 controlled), its verification gives it the control',
            e.focus() === 0 && pendOf(e.ctx) === e.unit && e.verify() === e.unit.number, e.focus());
        e = start();
        e.app.multiboxchange();
        check('    ... switch key to the unit during the hold: P1 keeps the control, the hold running out unverified gives none, its verification does',
            e.focus() === 0 && e.go() === 0 && e.unit._lmFocusWait === 1 && e.verify() === e.unit.number, e.focus());
        e = start({ mainAlive: false });
        e.app.multiboxchange(); e.app.multiboxchange();
        check('    ... P1 chosen during the hold but not alive (in the menu): the unit takes the focus once verified (not at the timeout)', e.go() === 0 && e.verify() === e.unit.number, e.focus());
    }
    /* the unit cannot be opened (the socket throws): nothing changes */
    {
        const e = mk({ mainAlive: false });
        e.app.setShowFullSpectator();
        const grid = e.tiles(), socks = e.sockOf(grid), create = e.ctx.createLegendWebSocket;
        e.ctx.createLegendWebSocket = () => { throw new Error('refused'); };
        const err = e.ctx.console.error;
        e.ctx.console.error = () => { };
        let threw: unknown = null;
        try { e.app.multiboxchange(); } catch (x: unknown) { threw = x; }
        e.ctx.console.error = err;
        e.ctx.createLegendWebSocket = create;
        check('23. the unit cannot be opened: no throw, no unit, focus and main session unchanged (no spawn), the tiles kept', !threw && e.units().length === 0 && e.focus() === 0 &&
            e.ctx.played === 0 && e.LM.multiBoxPlayerExists !== true && e.same(grid, socks), threw);
    }
    /* MBH-1: a refused unit on Sigmally / Senpa (a unit speaks only the agar.io handshake there):
     * Tab, the roster's + and mbEnable open nothing (no socket, no slot held, no spawn of P1, no
     * profile question first), a toast with the server's own text; a unit opened before is not
     * reconnected there */
    for (const st of ['sigmally', 'senpa']) {
        const e = mk({ mainAlive: false }), c = e.ctx;
        let asked = 0;
        /* P2 has no profile of its own: a unit allowed would ask for one first (_lmMbAskFirst) */
        c.profiles.push({ nick: 'P1', skinURL: '' }, { nick: 'P2', skinURL: '' });
        e.app.mbSlots = [0];
        e.app._lmMbAsk = () => { asked++; };
        e.LM.serverType = st;
        const n0 = e.sockets.length;
        e.app.multiboxchange();
        const u = e.app.mbEnable(), u2 = e.app.mbAddPlayer();
        const warned = (c.warnings || []).filter((t) => t.indexOf('game2.spMbNoServer') >= 0).length;
        check('23. MBH-1 ' + st + ': Tab / mbEnable / Add Player open no unit: no socket, no slot held, no spawn, no profile question, a toast says why',
            !u && !u2 && e.units().length === 0 && e.sockets.length === n0 && c.lmMbPlayers.count() === 1 && c.lmMbPlayers.reserved.every((r) => !r) &&
            c.played === 0 && asked === 0 && warned === 3 && e.focus() === 0, [e.units().length, e.sockets.length - n0, c.lmMbPlayers.count(), c.played, asked, warned].join());
        const f = mk(), fc = f.ctx;
        f.LM.serverType = '';
        const p2 = f.app.mbEnable();
        f.LM.serverType = st;
        const n1 = f.sockets.length, cw = fc.console.warn;
        fc.console.warn = () => { };
        if (p2) p2.connect();
        fc.console.warn = cw;
        check('    ... a unit opened before: its connect() there opens no socket', !!p2 && f.sockets.length === n1, f.sockets.length - n1);
    }
    /* the server closes the unit, or asks it for a captcha: the main player keeps playing, the tiles stay */
    for (const how of ['close', 'captcha']) {
        const e = mk();
        e.app.setShowFullSpectator();
        e.tiles().forEach(e.handshake);
        const grid = e.tiles(), socks = e.sockOf(grid);
        e.app.multiboxchange();
        const unit = e.units()[0];
        unit.socket.readyState = 1; unit.socket.onopen!();
        if (how === 'close') { unit.socket.readyState = 3; unit.socket.closed = true; unit.socket.onclose!(); }
        else unit.handleMessage(new DataView(Uint8Array.of(85).buffer));
        check('23. the server ' + (how === 'close' ? 'closes the new unit' : 'asks the new unit for a captcha') + ': focus back on the main player, it keeps playing, no menu, the tiles untouched',
            e.focus() === 0 && e.LM.play === true && !e.ctx.menuShown && e.same(grid, socks) &&
            (how === 'close' || (e.units().length === 0 && e.LM.multiBoxPlayerExists === false)), [e.focus(), e.ctx.menuShown, e.units().length].join());
    }
    /* nothing of ours alive (the main player in the menu), Full Map on: the switch key chooses the
     * dead unit and leaves the menu to its spawn; the server then asks it for a captcha (opcode 85):
     * the menu again (the switch hid it and the removal of a dead unit only moved the focus, so none
     * was left). The socket of the last living player closing: the menu too (a lost socket never
     * showed one, also when it never came back); the tiles untouched in both */
    for (const how of ['captcha', 'close']) {
        const e = mk({ mainAlive: false });
        e.app.setShowFullSpectator();
        e.tiles().forEach(e.handshake);
        const grid = e.tiles(), socks = e.sockOf(grid);
        e.app.multiboxchange();
        const unit = e.units()[0];
        unit.socket.readyState = 1; unit.socket.onopen!();
        let hidden = 0;
        e.app.hideMenu = () => { hidden++; };
        const shown = e.ctx.menuShown || 0;
        if (how === 'captcha') {
            unit.active = false;
            e.ctx._lmMbDeathMenuAt = Date.now();
            e.ctx.lmSetMbUnit(0);
            const sw = e.app.multiboxchange();
            e.ctx.lmMbPlayers.selectPlayer(unit, 'roster');
            const kept = !sw && hidden === 0 && e.focus() === unit.number && !!e.ctx._lmMbDeathMenuAt;
            unit.handleMessage(new DataView(Uint8Array.of(85).buffer));
            check('23. nothing alive, the switch key skips the dead unit and explicit selection keeps the menu for its spawn; a captcha on it shows the menu, focus on P1, the tiles untouched',
                kept && (e.ctx.menuShown || 0) - shown === 1 && e.focus() === 0 && e.units().length === 0 && e.same(grid, socks), [kept, hidden, (e.ctx.menuShown || 0) - shown, e.focus()].join());
        } else {
            unit.active = true; LC.put(e.ctx.lmMbPlayers, unit);
            unit.socket.readyState = 3; unit.socket.closed = true; unit.socket.onclose!();
            check('23. nothing else alive, the last unit\'s socket closes: the menu once (its spawn after the reconnect may hide it), focus on P1, the tiles untouched',
                (e.ctx.menuShown || 0) - shown === 1 && !!e.ctx._lmMbDeathMenuAt && e.focus() === 0 && e.same(grid, socks), [(e.ctx.menuShown || 0) - shown, e.focus()].join());
        }
    }
    /* 23c. MB-R31: a send that did not go out (the socket's send throws: sendBuffer / sendMessage
     * false) commits nothing: sendPosition false with the last target kept, sendSpectate /
     * sendFreeSpectate leave their flags and the cursor loop as they were */
    {
        const e = mk();
        e.app.multiboxchange();
        const unit = e.units()[0];
        unit.socket.readyState = 1; unit.socket.onopen!();
        unit.connectionOpened = true; unit.protocolKey = 5; unit.clientKey = 7; unit.active = true; LC.put(e.ctx.lmMbPlayers, unit);
        const okSend = unit.sendPosition(100, 200);
        const t0 = [unit.targetX, unit.targetY];
        unit.socket.send = () => { throw new Error('send failed'); };
        const bad = unit.sendPosition(300, 400);
        check('23c. MB-R31: sendPosition with sendMessage failing: false, target unchanged (a sent one: true, target set)',
            okSend === true && t0.join() === '100,200' && bad === false && unit.targetX === 100 && unit.targetY === 200, [okSend, t0.join(), bad, unit.targetX, unit.targetY].join());
        unit.isSpectateEnabled = false; unit.isFreeSpectate = false; unit.staticX = null;
        e.ctx.lmNetTick.remove(unit.positionController); /* its cursor: an entry of the shared run (net-tick.js), not a timer id */
        unit.positionController = null;
        const sa = unit.sendAction(18), ss = unit.sendSpectate(), sf = unit.sendFreeSpectate(true);
        check('    ... sendAction false; sendSpectate / sendFreeSpectate(true) failed: flags off, no cursor loop started',
            sa === false && ss === false && sf === false && unit.isSpectateEnabled === false && unit.isFreeSpectate === false && unit.positionController === null,
            [sa, ss, sf, unit.isSpectateEnabled, unit.isFreeSpectate, unit.positionController].join());
        unit.socket.send = function (this: SocketMock) { this.sent++; };
        const sf2 = unit.sendFreeSpectate(true);
        check('    ... the same request once the send goes out: free spectate on, cursor loop running', sf2 === true && (unit.isFreeSpectate as boolean) === true && unit.positionController != null);
    }
    /* 23d. MB-R40: a throw in the middle of a cleanup does not leave it half done */
    {
        const e = mk();
        e.app.setShowFullSpectator();
        e.tiles().forEach(e.handshake);
        e.app.multiboxchange();
        const unit = e.units()[0], sock = unit.socket, slot = unit.slotId;
        unit.socket.readyState = 1; unit.socket.onopen!(); unit.active = true; LC.put(e.ctx.lmMbPlayers, unit);
        e.ctx.lmSetMbUnit(unit.number);
        const errs: string[] = [];
        e.ctx.console.error = (...a: unknown[]) => { errs.push(a.join(' ')); };
        unit.terminate = () => { throw new Error('terminate failed'); };
        let threw: unknown = null, r: unknown;
        try { r = e.ctx.lmMbRemoveUnit!(unit, 'removed'); } catch (err: unknown) { threw = err; }
        const reg = e.ctx.lmMbPlayers;
        check('23d. MB-R40: terminate throws in lmMbRemoveUnit: the socket closed, out of spects, its slot released, focus on P1, reported',
            !threw && r === true && sock.closed === true && unit.socket === null && !e.ctx.spects.includes(unit) && !!slot && reg.slots[slot!] == null && e.focus() === 0 && errs.length === 1,
            [threw && (threw as { message?: unknown }).message, r, sock.closed, e.ctx.spects.includes(unit), slot, reg.slots[slot!] && reg.slots[slot!]!.number, e.focus(), errs.length].join());
        /* Full Map off with one tile's close throwing: every other tile closed, spects compacted */
        const grid = e.tiles();
        grid[3].closeConnection = () => { throw new Error('close failed'); };
        threw = null;
        try { e.app.setShowFullSpectator(); } catch (err: unknown) { threw = err; }
        check('    ... Full Map off, one tile\'s closeConnection throws: no throw, the others closed, spects compacted (no tile, no null)',
            !threw && e.ctx.lmSpecMode === 'off' && e.tiles().length === 0 && e.ctx.spects.every(Boolean) && grid.every((t, i) => i === 3 || t.closedByUser),
            [threw && (threw as { message?: unknown }).message, e.ctx.lmSpecMode, e.tiles().length, e.ctx.spects.length].join());
        /* in-game reconcile with a stray tile whose close throws: no null written into spects */
        e.ctx.lmSpecMode = 'ingame';
        const stray = { number: 99, player: false, tile: 0, closeConnection() { throw new Error('close failed'); } } as unknown as SpectMock;
        e.ctx.spects.push(stray);
        threw = null;
        try { e.LM._lmSpecReconcile(); } catch (err: unknown) { threw = err; }
        check('    ... in-game reconcile, a tile\'s close throws: no throw, the tile gone, no null in spects, one in-game spectator',
            !threw && !e.ctx.spects.includes(stray) && e.ctx.spects.every(Boolean) && e.ctx.spects.filter((s) => !s.player && s.tile == null).length === 1,
            [threw && (threw as { message?: unknown }).message, e.ctx.spects.length].join());
        /* multibox off with the unit's close throwing: spects compacted, every slot free, focus on P1 */
        e.ctx.lmSpecMode = 'off';
        e.app.multiboxchange();
        const u2 = e.units()[0];
        e.ctx.lmSetMbUnit(u2.number);
        u2.closeConnection = () => { throw new Error('close failed'); };
        threw = null;
        try { e.LM._lmMbStop(); } catch (err: unknown) { threw = err; }
        check('    ... multibox off, the unit\'s closeConnection throws: no throw, out of spects, slots released, focus on P1',
            !threw && e.units().length === 0 && reg.slots.every((s) => s == null) && e.focus() === 0, [threw && (threw as { message?: unknown }).message, e.units().length, e.focus()].join());
        /* the real closeConnection with flushCellsData throwing: socket closed and the state reset, then the error */
        e.app.multiboxchange();
        const u3 = e.units()[0], s3 = u3.socket;
        u3.flushCellsData = () => { throw new Error('flush failed'); };
        let resets = 0;
        const rcs = u3.resetConnectionState; u3.resetConnectionState = function (this: SpectMock) { resets++; return rcs.call(this); };
        threw = null;
        try { u3.closeConnection(); } catch (err: unknown) { threw = err; }
        check('    ... closeConnection, flushCellsData throws: socket closed and detached, state reset, the error passed on',
            !!threw && s3.closed === true && u3.socket === null && resets === 1 && u3.closedByUser === true, [threw && (threw as { message?: unknown }).message, s3.closed, resets].join());
        /* onclose with terminate('disconnect') throwing: flush, reset and the reconnect timer still run */
        e.ctx.lmMbPlayers.selectPlayer(u3, 'roster');
        const u4 = e.units().filter((u) => u !== u3)[0] || e.units()[0], s4 = u4.socket;
        s4.readyState = 1; s4.onopen!(); u4.active = true; LC.put(e.ctx.lmMbPlayers, u4);
        u4.terminate = () => { throw new Error('terminate failed'); };
        let flushed = 0; u4.flushCellsData = () => { flushed++; };
        threw = null;
        try { s4.readyState = 3; s4.closed = true; s4.onclose!(); } catch (err: unknown) { threw = err; }
        check('    ... onclose, terminate(\'disconnect\') throws: no throw, cells flushed, reconnect timer set',
            !threw && flushed === 1 && u4.socket === null && !!u4.reconnectTimer, [threw && (threw as { message?: unknown }).message, flushed, !!u4.reconnectTimer].join());
    }
}
/* 23e. MB-30 regression: the main connection's sendFreeSpectate toggles (it takes no argument):
 * Watch killer with free spectate already on, and a follow pick on Sigmally (whose Spectate is free
 * spectate), keep it on (real sendSpectate / sendFreeSpectate / _lmSpecFree / _lmWatchKiller) */
{
    interface LMock {
        isFreeSpectate: boolean;
        isSpectateEnabled: boolean;
        play: boolean;
        _isWorldSpectating: boolean;
        isLegendWorld: boolean;
        serverType: string;
        sigOpcodeMap?: Record<string, unknown>;
        cells: unknown[];
        indexedCells: Record<string, unknown>;
        _lmKiller?: { cellId: number; nick: string; mass: number };
        _lmSpecCell?: unknown;
        _lmWatchKiller(): void;
        _lmSpecFree(): boolean;
    }
    interface C23e {
        window: Record<string, unknown>;
        console: Console;
        Date: DateConstructor;
        Number: NumberConstructor;
        setTimeout: (fn: () => void) => void;
        lmMultiboxControlledPlayer: () => number;
        $: () => { is: () => boolean };
        _sent?: number[];
        _L?: LMock;
    }
    const at = (h: string) => { const i = src.indexOf(h); return i < 0 ? null : block(h.slice(0, h.indexOf('{') + 1), i); };
    const parts = [at('        sendSpectate() {\n            this._lmSpecLb = null;'), at('        sendFreeSpectate() {\n            this._lmSpecLb = null;'),
        block('        _lmSpecFree() {'), block('        _lmWatchKiller() {')];
    if (parts.some((p) => !p)) check('23e. main sendSpectate / sendFreeSpectate / _lmSpecFree / _lmWatchKiller found', false);
    else {
        const c: C23e = { window: {}, console, Date, Number, setTimeout: (fn: () => void) => fn(), lmMultiboxControlledPlayer: () => 1, $: () => ({ is: () => false }) };
        vm.createContext(c);
        /* lmSetFreeSpectate (lib-guard.js), the writer of isFreeSpectate these methods call */
        vm.runInContext(sourcePaths.readStateTable(), c);
        const mkL = (st: Partial<LMock>): LMock => { c._sent = []; vm.runInContext('var _L = {' + parts.join(',\n') + ', sendAction: function (o) { _sent.push(o); } };', c);
            return Object.assign(c._L!, { play: false, isFreeSpectate: false, isSpectateEnabled: false, _isWorldSpectating: false, isLegendWorld: false, serverType: 'agario', cells: [], indexedCells: {} }, st); };
        let L = mkL({ isFreeSpectate: true, isSpectateEnabled: true, _lmKiller: { cellId: 9, nick: 'k', mass: 100 } });
        L._lmWatchKiller();
        check('23e. Watch killer with free spectate on: it stays on, nothing toggled', L.isFreeSpectate === true && c._sent!.length === 0 && !!L._lmSpecCell, c._sent!.join());
        L = mkL({ isSpectateEnabled: false, _lmKiller: { cellId: 9, nick: 'k', mass: 100 } });
        L._lmWatchKiller();
        check('    ... from the menu (spectate off): Spectate then free spectate on', L.isFreeSpectate === true && c._sent!.join() === '1,18', c._sent!.join());
        L = mkL({ serverType: 'sigmally', sigOpcodeMap: {}, _isWorldSpectating: true });
        const on = L._lmSpecFree();
        check('    ... a follow pick on Sigmally (its Spectate is free spectate): free spectate on, not toggled off again', on === true && L.isFreeSpectate === true && c._sent!.join() === '18,19', c._sent!.join());
    }
}

/* 24. the login with the other provider's account (real spect.js, case 242): one unit holds it, a
 * third player plays as guest; a login popup's answer is taken only by the socket and slot that
 * asked; the 60 s wait of an earlier socket sends no nick on the new one */
{
    const e = realEnv();
    const c = e.ctx;
    Object.assign(c, { ogarcopythelb: {}, core: null, played: 0, play: () => { c.played = (c.played || 0) + 1; } });
    vm.runInContext('Object.assign(application, {' + mbMethods.map((m) => m[1]).join(',\n') + '}); application.hideMenu = function () {};', c);
    c.defaultmapsettings.multiboxAmount = 3;
    c.legendmod.play = true;
    c.FB = { login() { } }; c.facebookRelogin = () => true;
    Object.assign(c.master, { context: 'google', accessTokenFB: 'fb-token', accessTokenFBAt: Date.now(), facebookLogin() { c.popups = (c.popups || 0) + 1; } });
    e.app.mbEnable();
    const p3 = e.app.mbAddPlayer()!;
    const p2 = c.lmMbPlayers.get(2)!;
    const spy = (u: SpectMock) => { u.tokens = []; u.nicks = 0; u.sendFbToken = (t: string) => u.tokens!.push(t); u.handleSendNick = () => { u.nicks = (u.nicks || 0) + 1; return true; }; };
    spy(p2); spy(p3);
    /* open (254 / 255), its cipher (241: the keys), its hello (242): an agar.io socket takes a spawn only after both */
    const login = (u: SpectMock) => { u.socket.readyState = 1; u.socket.onopen!(); u.protocolKey = 5; u.clientKey = 7; u.handleMessage(new DataView(Uint8Array.of(242, 0, 0, 0, 0).buffer)); };
    login(p2); login(p3);
    check('24. P2 logs in with the other account (cached token), P3 plays as guest (one account never on two sockets)',
        p2.tokens!.join() === 'fb-token' && p3.tokens!.length === 0 && p3.nicks === 1 && c.lmMbPlayers.tokenSlot === 2, [p2.tokens, p3.tokens, p3.nicks].join(' / '));
    p3.connect(); login(p3);
    check('    ... P3 again (a reconnect): still a guest', p3.tokens!.length === 0 && p3.nicks === 2);
    /* no cached token: the popup; P2 reconnects before the answer */
    c.master.accessTokenFB = null;
    /* AUTH-FB-LOGIN: window.FB is there but master-oauth.js has not run its init yet (no facebookRelogin):
     * master.facebookLogin() is still its "loading" / "blocked" notice and would never answer */
    const fbReady = c.facebookRelogin, guestNicks = p2.nicks || 0;
    c.facebookRelogin = undefined;
    p2.connect(); login(p2);
    check('    ... the Facebook SDK in the page but not ready yet: P2 plays as guest, no popup that cannot answer',
        !c.MultiPending && !c.popups && p2.nicks === guestNicks + 1 && (p2.tokens || []).join() === 'fb-token', [c.popups, p2.nicks, guestNicks].join());
    c.facebookRelogin = fbReady;
    p2.connect();
    login(p2);
    check('    ... no cached token: P2 waits for the login popup', c.MultiPending === p2 && c.popups === 1);
    const waits = () => [...e.timers.entries()].filter(([, t]) => t.ms === 60000);
    p2.connect();
    check('    ... P2 reconnects meanwhile: one 60 s wait left (the old socket\'s cleared)', waits().length === 1, waits().length);
    c.master.accessTokenFB = 'late'; c.master.accessTokenFBAt = Date.now();
    c.MultiTokenReady(c.MultiPending, true);
    check('    ... the popup\'s answer for the old socket is not sent on the new one', p2.tokens!.join() === 'fb-token');
    const nicks = p2.nicks;
    waits().forEach(([id, t]) => { e.timers.delete(id); t.fn(); });
    check('    ... the 60 s wait ends: the login slot is let go, no nick on the new socket', c.MultiPending === null && p2.nicks === nicks);
    c.master.accessTokenFB = null;
    login(p2);
    c.master.accessTokenFB = 'fresh'; c.master.accessTokenFBAt = Date.now();
    c.MultiTokenReady(c.MultiPending, true);
    check('    ... an answer for the socket that asked is sent', p2.tokens!.join() === 'fb-token,fresh');
    c.master.accessTokenFB = null;
    login(p2);
    const asked = c.MultiPending;
    e.app.mbRemovePlayer(2);
    c.master.accessTokenFB = 'gone';
    c.MultiTokenReady(asked, true);
    check('    ... a removed unit takes no answer', p2.tokens!.join() === 'fb-token,fresh' && c.lmMbPlayers.tokenSlot === 0);
}

/* 24. Rotate Map (rotateminimapsectors) and the teammate orientation (updatevnr) with Full Map off and
 *     on and with 1, 2 and 6 players open: both go to the display flip (settechvnr / setvnr), the same
 *     as with nothing open (they were refused with a toast while any unit or tile was open); a
 *     manual rotation still wins over the teammate orientation; the old orientation server is not
 *     back (no setting, no call) */
{
    interface RotCtx {
        window?: RotCtx;
        console: { log(): void };
        Number: NumberConstructor;
        Math: Math;
        toastr: { warning(): void };
        lmT: (k: string) => string;
        Premadeletter123: string;
        consoleMsgLM: string;
        spects?: Array<{ number: number; player: boolean; staticX?: number; staticY?: number }>;
        legendmod?: { vnr: number; ws: string; bgpi: number; play: boolean; playerMass: number; setrot: number; rotcnt: number };
        application?: { settechvnr(v: unknown): boolean };
        rotateminimapsectors?: () => void;
        manualRotationLocked?: boolean;
        __upd?: { updatevnr: () => void };
    }
    const rot = block('function rotateminimapsectors() {'), upd = block('        updatevnr() {');
    if (!rot || !upd) check('rotateminimapsectors / updatevnr found in ogario.v4.js', false);
    else {
        const tile = (n: number) => ({ number: n, player: false, staticX: 0, staticY: 0 }), unitP = (n: number) => ({ number: n, player: true });
        const cases: Array<[string, Array<{ number: number; player: boolean; staticX?: number; staticY?: number }>]> = [['nothing open (1 player)', []], ['Full Map on (15 tiles)', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map(tile)],
            ['2 players', [unitP(1)]], ['6 players', [1, 2, 18, 5, 9].map(unitP)], ['6 players and Full Map on', ([1, 2, 18, 5, 9].map(unitP) as Array<{ number: number; player: boolean; staticX?: number; staticY?: number }>).concat([3, 4, 20, 21].map(tile))]];
        for (const [name, open] of cases) {
            const r: { manual: unknown[]; auto: unknown[]; toasts: number } = { manual: [], auto: [], toasts: 0 };
            const c: RotCtx = { console: { log() { } }, Number, Math, toastr: { warning() { r.toasts++; } }, lmT: (k: string) => k, Premadeletter123: 'LM', consoleMsgLM: '' };
            c.window = c;
            c.spects = open;
            c.legendmod = { vnr: 0, ws: 'wss://live-arena-1.agar.io:443', bgpi: 0, play: false, playerMass: 0, setrot: 0, rotcnt: 0 };
            c.application = { settechvnr(v: unknown) { r.manual.push(v); return true; } };
            vm.createContext(c);
            vm.runInContext(rot + '\nvar __upd = ({' + upd + '});', c);
            c.rotateminimapsectors!();
            check('Rotate Map, ' + name + ': applied as a display flip (vnr 0 -> 3), no refusal', r.manual.join() === '3' && r.toasts === 0 && c.manualRotationLocked === true, JSON.stringify(r));
            const app = { teamPlayers: [{ alive: true, lbgpi: 2, mass: 9000 }], setvnr(b: unknown) { r.auto.push(b); return true; } };
            c.manualRotationLocked = false;
            c.__upd!.updatevnr.call(app);
            check('  ... teammate orientation, ' + name + ': applied (setvnr from the teammate\'s quadrant), no refusal', r.auto.join() === '2' && r.toasts === 0, JSON.stringify(r));
            const nAuto = r.auto.length;
            c.manualRotationLocked = true;
            c.__upd!.updatevnr.call(app);
            check('  ... after a manual rotation it does not undo it', r.auto.length === nAuto);
        }
        check('the retired orientation server is not back: no setting or call for it in rotateminimapsectors / updatevnr',
            !/orientationServer|rotateMapServer|rotationServer/i.test(rot + upd));
    }
}

/* 25. a unit's nick and the maximum, with the real spect.js: each unit spawns with its slot profile's
 *     nick whatever "Players glow (profile colors)" (multiBoxShadow) is (the nick read back from its
 *     spawn packet, opcode 0), the main nick only for a profile without one; its own cells show the
 *     nick it spawned with, keep the server's name (_lmSrvName) and carry their profile's skin. A
 *     profile chosen, a middle slot removed and added again, the maximum lowered / raised, a
 *     reconnect and a server change keep that. window.addBox keeps Settings "Maximum Multibox
 *     players": a refused unit opens no socket, the Full Map tiles never count, a unit whose socket
 *     cannot be made frees its slot */
for (const glow of [false, true]) {
    const tag = '25. glow ' + (glow ? 'on' : 'off');
    const e = realEnv();
    const c = e.ctx;
    Object.assign(c, { ogarcopythelb: {}, core: null, played: 0, play: () => { c.played = (c.played || 0) + 1; } });
    vm.runInContext('Object.assign(application, {' + mbMethods.map((m) => m[1]).join(',\n') + '}); application.hideMenu = function () {};', c);
    c.legendmod.play = true;
    c.nick = 'Alpha'; /* the main nick field (#nick) */
    c.defaultmapsettings.multiBoxShadow = glow;
    c.defaultmapsettings.multiboxAmount = 6;
    /* profile 3 has no nick (the main nick is sent), profile 5 has the main player's nick */
    [['Alpha', 'skA'], ['Beta', 'skB'], ['Gamma', 'skC'], ['', 'skD'], ['Delta', 'skE'], ['Alpha', 'skF'], ['Omega', 'skG']]
        .forEach(([nick, skinURL]) => c.profiles.push({ nick, skinURL }));
    c.application.mbSlots = [0, 1, 2, 3, 4, 5];
    let cellId = 7000;
    /* a spawn: the nick in the spawn packet, then the first own cell (opcode 32, then its record
     * with the server's name); returns what was sent and what that cell shows */
    interface SpawnRes { sent: string; shown: string; nick: string | undefined; srv: string; skin: string | undefined; own: boolean; }
    const spawn = (u: SpectMock): SpawnRes => {
        const sent: string[] = [];
        u.sendMessage = (v: DataView) => { if (v.getUint8(0) === 0) { let s = ''; for (let i = 1; i < v.byteLength && v.getUint8(i); i++) s += String.fromCharCode(v.getUint8(i)); sent.push(s); } return true; };
        u.active = false;
        u.handleSendNick();
        const id = ++cellId, cell: { id: number; x: number; y: number; size: number; targetSize: number; spectator: number; _lmGen: number; _lmSrvName: string; targetNick: string; skin?: string; _lmOwner?: unknown } =
            { id, x: 0, y: 0, size: 50, targetSize: 50, spectator: u.number, _lmGen: u.connectionGeneration, _lmSrvName: 'srv:' + sent[0], targetNick: 'srv:' + sent[0] };
        c.legendmod.indexedCells['' + id] = cell;
        u._lmOwnAdd(id);
        return { sent: sent.join('|'), shown: cell.targetNick, nick: u.nick, srv: cell._lmSrvName, skin: cell.skin, own: cell._lmOwner === u };
    };
    const ok = (r: SpawnRes | null | undefined, nick: string, skin: string) => !!r && r.sent === nick && r.shown === nick && r.nick === nick && r.srv === 'srv:' + nick && r.skin === skin && r.own;
    const units = () => c.spects.filter((x) => x && x.player);
    const p2 = e.app.mbEnable()!, more = [e.app.mbAddPlayer(), e.app.mbAddPlayer(), e.app.mbAddPlayer(), e.app.mbAddPlayer()];
    const all = [p2, ...more];
    const got = all.map((u) => u && spawn(u));
    const want = [['Beta', 'skB'], ['Gamma', 'skC'], ['Alpha', 'skD'], ['Delta', 'skE'], ['Alpha', 'skF']];
    check(tag + ': P2..P6 spawn with their slot profiles\' nicks (no nick: the main one; the same nick as P1 too), the cells show the nick sent, the server name kept, each its own skin',
        all.every(Boolean) && all.map((u) => u!.slotId).join() === '2,3,4,5,6' && got.every((r, i) => ok(r, want[i][0], want[i][1])), JSON.stringify(got));
    /* a profile chosen for P2 / P3 (their slots swapped): their next spawn */
    c.application.mbSlots[1] = 2; c.application.mbSlots[2] = 1;
    const sw = [spawn(p2), spawn(more[0]!)];
    check(tag + ': profiles chosen (P2 <-> P3): the next spawns send and show the new nicks', ok(sw[0], 'Gamma', 'skC') && ok(sw[1], 'Beta', 'skB'), JSON.stringify(sw));
    c.application.mbSlots[1] = 1; c.application.mbSlots[2] = 2;
    /* the middle slot (P4) removed and opened again */
    const p4 = more[1];
    e.app.mbRemovePlayer(4);
    const q4 = e.app.mbAddPlayer();
    const r4 = q4 && spawn(q4);
    check(tag + ': P4 removed and added again: slot 4, its profile (no nick: the main one) and skin', !!q4 && q4 !== p4 && q4.slotId === 4 && ok(r4, 'Alpha', 'skD'), JSON.stringify(r4));
    /* the maximum lowered: nobody closes, each keeps its profile, nothing opens */
    const sockets0 = e.sockets.length;
    c.defaultmapsettings.multiboxAmount = 2;
    const refused = [c.addBox(), e.app.mbAddPlayer()];
    const r5 = spawn(more[2]!);
    check(tag + ': maximum lowered 6 -> 2: the five stay, P5 respawns as Delta, addBox / Add Player refuse with no socket made',
        refused.every((x) => x === null) && units().length === 5 && e.sockets.length === sockets0 && ok(r5, 'Delta', 'skE'), JSON.stringify(r5));
    c.defaultmapsettings.multiboxAmount = 6;
    e.app.mbRemovePlayer(6);
    const q6 = c.addBox(), r6 = q6 && spawn(q6);
    check(tag + ': raised again, P6 removed: a direct addBox opens slot 6 with its profile (P1\'s nick, its own skin), then nothing more',
        !!q6 && q6.slotId === 6 && ok(r6, 'Alpha', 'skF') && c.addBox() === null && e.sockets.length === sockets0 + 1, JSON.stringify(r6));
    /* a reconnect (a new socket, the nick of the old one forgotten): the same nick again */
    const gen = p2.connectionGeneration;
    p2.connect();
    const rr = spawn(p2);
    check(tag + ': P2 reconnects: spawns again as Beta, shown as Beta', p2.connectionGeneration !== gen && ok(rr, 'Beta', 'skB'), JSON.stringify(rr));
    /* a server change: every unit closes; multibox started again on the new server */
    c.legendmod.flushSpecsData();
    const n2 = e.app.mbEnable(), n3 = e.app.mbAddPlayer();
    const rs = [n2 && spawn(n2), n3 && spawn(n3)];
    check(tag + ': a server change, then P2 / P3 again: Beta and Gamma, as before', units().length === 2 && n2 !== p2 && ok(rs[0], 'Beta', 'skB') && ok(rs[1], 'Gamma', 'skC'), JSON.stringify(rs));
}
{
    /* the maximum at window.addBox with real sockets and Full Map open */
    const e = realEnv();
    const c = e.ctx;
    c.legendmod.play = true;
    e.app.setShowFullSpectator();
    const tiles = e.fullOf().length, s0 = e.sockets.length;
    c.defaultmapsettings.multiboxAmount = 2;
    const a = c.addBox(), b = c.addBox();
    check('25. Full Map on (' + tiles + ' tiles), maximum 2: addBox opens P2 (the tiles do not count), a second one gives null and opens no socket',
        tiles === 15 && !!a && a.slotId === 2 && b === null && e.sockets.length === s0 + 1 && c.lmMbPlayers.count() === 2, e.sockets.length - s0);
    c.defaultmapsettings.multiboxAmount = 6;
    const six: Array<SpectMock | null> = [];
    for (let i = 0; i < 6; i++) six.push(c.addBox());
    check('    ... maximum 6: four more (five units), then null, one socket each, the tiles untouched',
        six.filter(Boolean).length === 4 && six.slice(4).every((x) => x === null) && e.sockets.length === s0 + 5 && c.lmMbPlayers.count() === 6 && e.fullOf().length === 15);
    c.lmMbPlayers.release(6, c.lmMbPlayers.get(6)!.slotEpoch!);
    const cls = c.createLegendWebSocket;
    c.createLegendWebSocket = () => { throw new Error('socket refused'); };
    let threw = false;
    try { c.addBox(); } catch (err: unknown) { threw = err instanceof Error && /socket refused/.test(err.message); }
    c.createLegendWebSocket = cls;
    check('    ... a socket that cannot be made: addBox throws, the slot held for it is free again (count 5, not busy)',
        threw && c.lmMbPlayers.count() === 5 && !c.lmMbPlayers._busy && !c.lmMbPlayers.reserved[6], c.lmMbPlayers.count());
    /* connect() fails after the socket was made (the Spect constructor never returns it to addBox) */
    const t0 = e.timers.size, n0 = c.spects.length;
    interface HalfSock { url: string; readyState: number; closed?: boolean; onopen?: unknown; onclose?: unknown; close(): void; binaryType: string; }
    let half: HalfSock | null = null;
    c.createLegendWebSocket = (url: string) => {
        half = { url, readyState: 0, close() { this.readyState = 3; this.closed = true; }, set binaryType(_v: string) { throw new Error('half made'); } };
        e.sockets.push(half as unknown as SocketMock);
        return half as unknown as SocketMock;
    };
    threw = false;
    try { c.addBox(); } catch (err: unknown) { threw = err instanceof Error && /half made/.test(err.message); }
    c.createLegendWebSocket = cls;
    const hf = half as HalfSock | null;
    check('    ... connect() throws after making the socket: that socket is closed with no handler, no timer left, not in spects, the slot free again',
        threw && !!hf && hf.closed === true && hf.onopen == null && hf.onclose == null && e.timers.size === t0 && c.spects.length === n0 &&
        c.lmMbPlayers.count() === 5 && !c.lmMbPlayers._busy && !c.lmMbPlayers.reserved[6], [threw, hf && hf.closed, e.timers.size - t0, c.spects.length - n0].join());
    /* a server change (LM.flushSpecsData) while one connection's close throws part way */
    const err0 = c.console.error;
    c.console.error = () => { };
    c.spects[0].flushCellsData = () => { throw new Error('flush broke'); };
    let thrown: unknown = null;
    try { c.legendmod.flushSpecsData(); } catch (x: unknown) { thrown = x; }
    c.console.error = err0;
    check('    ... a server change with one connection whose close throws: every other socket closed, spects empty, every slot free, no throw',
        !thrown && e.open() === 0 && c.spects.length === 0 && c.lmMbPlayers.count() === 1, [thrown && (thrown as { message?: unknown }).message, e.open(), c.spects.length, c.lmMbPlayers.count()].join());
}
/* 25n. MB-R31 (handoff 2026-11-30 section 6): a unit's nick is a spawn request that went out
 *      (real spect.js handleSendNick / sendNick): a send the socket refused (sendMessage false)
 *      leaves the nick its cells show (nick) and the one it spawned with (playerNick) as they were
 *      and loads no profile skin; the request that goes out sets both, the spawn packet byte for
 *      byte the one before (opcode 0, the nick in UTF-8, 0, token "0", 0), Greek and ASCII; a slot
 *      without a profile sends no nick, a profile without one the main nick; a living unit sends none */
{
    const e = realEnv();
    const c = e.ctx;
    c.legendmod.play = true;
    c.nick = 'Main';
    c.defaultmapsettings.multiboxAmount = 6;
    c.profiles.push({ nick: 'P1', skinURL: 'sk0' }, { nick: 'Ωμέγα', skinURL: 'sk1' }, { nick: '', skinURL: 'sk2' });
    const loads: string[] = [];
    Object.assign(c.application, { customSkinsCache: {}, loadSkin: (_cache: unknown, url: string) => { loads.push(url); } });
    const u = c.addBox()!;
    let ok = false, wire: number[] = [];
    u.sendMessage = (v: DataView) => { wire = []; for (let i = 0; i < v.byteLength; i++) wire.push(v.getUint8(i)); return ok; };
    const want = (n: string) => [0].concat(Array.from(Buffer.from(n, 'utf8')), [0, 48, 0]).join();
    u.active = false; u.nick = 'previous'; u.playerNick = 'previous';
    const r1 = u.handleSendNick();
    check('25n. MB-R31 the spawn send refused: false, nick and playerNick unchanged, no profile skin loaded',
        !!u && r1 === false && u.nick === 'previous' && u.playerNick === 'previous' && loads.length === 0, [r1, u && u.nick, u && u.playerNick, loads.length].join());
    ok = true;
    const r2 = u.handleSendNick();
    check('    ... sent: true, both the profile nick (Greek), its skin loaded once, the packet opcode 0 + UTF-8 + 0 + "0" + 0',
        r2 === true && u.nick === 'Ωμέγα' && u.playerNick === 'Ωμέγα' && loads.join() === 'sk1' && wire.join() === want('Ωμέγα'), [r2, u.nick, u.playerNick, loads.join(), wire.join()].join(' / '));
    ok = false;
    check('    ... sendNick alone refused: false, playerNick unchanged', u.sendNick('other') === false && u.playerNick === 'Ωμέγα');
    ok = true;
    c.application.mbSlots[1] = 2;
    const r3 = u.handleSendNick();
    check('    ... a profile without a nick: the main nick (ASCII), packet as before', r3 === true && u.nick === 'Main' && u.playerNick === 'Main' && wire.join() === want('Main'), wire.join());
    c.application.mbSlots[1] = -1;
    const r4 = u.handleSendNick();
    check('    ... a slot without a profile: an empty nick', r4 === true && u.nick === '' && u.playerNick === '' && wire.join() === want(''), [u.nick, wire.join()].join(' / '));
    u.active = true; LC.put(c.lmMbPlayers, u); wire = [];
    check('    ... a living unit: no packet, nick unchanged', u.handleSendNick() === false && wire.length === 0 && u.nick === '');
}

/* 25o. Expanding Land startup, profile wire format, handshake failure, border readiness and 4s deadline notice */
{
    const e = realEnv(), c = e.ctx; c.legendmod.play = true; c.nick = 'Main';
    c.profiles.push({ nick: 'P1', skinURL: 'https://example.test/one.png' }, { nick: 'P2', skinURL: 'https://example.test/two.mp4' }, { nick: '', skinURL: 'https://example.test/three.png' });
    Object.assign(c.application, { customSkinsCache: {}, loadSkin() { } });
    const u = c.addBox()!; u._lmServerType = 'expandingland'; u.active = false;
    let wire = '', ok = true; u.sendMessage = (v: DataView) => { wire = Buffer.from(v.buffer, v.byteOffset, v.byteLength).subarray(1).toString('utf8').split('\0')[0]; return ok; };
    check('25o. EL profile: secondary video skin on wire and nickname separate', u.handleSendNick() === true && wire === '<https://example.test/two.mp4>P2' && u.playerNick === 'P2' && u.nick === 'P2', wire);
    c.application.mbSlots[1] = 2;
    check('    ... empty nickname does not inherit P1', u.handleSendNick() === true && wire === '<https://example.test/three.png>' && u.nick === '', wire);
    c.application.mbSlots[1] = -1;
    check('    ... unassigned slot sends no profile data', u.handleSendNick() === true && wire === '', wire);
    c.application.mbSlots[1] = 1; c.profiles[1].skinURL = 'https://example.test/' + 'x'.repeat(150);
    check('    ... overlong skin omitted, nickname intact', u.handleSendNick() === true && wire === 'P2', wire);
    c.application.mbSlots[1] = 1; c.profiles[1].skinURL = 'https://example.test/a>b';
    check('    ... delimiter-bearing skin omitted', u.handleSendNick() === true && wire === 'P2', wire);
    c.profiles[1].skinURL = 'https://example.test/\u03b1.png';
    check('    ... Unicode skin uses UTF-8', u.handleSendNick() === true && wire === '<https://example.test/\u03b1.png>P2', wire);
    c.profiles[1].skinURL = 'https://example.test/\ud800';
    check('    ... invalid Unicode skin cannot block spawn', u.handleSendNick() === true && wire === 'P2', wire);
    ok = false; c.profiles[1].nick = 'other';
    check('    ... refused send keeps previous nickname', u.handleSendNick() === false && u.nick === 'P2' && u.playerNick === 'P2');
    u.closeConnection();
}
{
    const e = realEnv(), c = e.ctx;
    Object.assign(e.LM, { play: true, integrity: false, isLegendWorld: true, serverType: 'expandingland', mapOffsetFixed: true });
    c.defaultmapsettings.mbAutoRespawn = false;
    c.warnings = [];
    const u = c.addBox();
    if (!u) {
        check('EL startup fixture: player created', false);
    } else {
        const wire: number[] = [];
        let permitJoin = false;
        u.sendMessage = (v: DataView) => {
            const op = v.getUint8(0);
            wire.push(op);
            return op !== 0 || permitJoin;
        };
        const joins = () => wire.filter((op) => op === 0).length;
        const border = () => {
            const v = new DataView(new ArrayBuffer(33));
            v.setUint8(0, 64);
            [-7071, -7071, 7071, 7071].forEach((n, i) => v.setFloat64(1 + i * 8, n, true));
            u.handleMessage(v);
        };
        u.socket.readyState = 1;
        u.socket.onopen!();
        check('EL startup: handshake (254,255) sent, not spawn-ready before border, zero joins',
            wire.join() === '254,255' && u.connectionOpened && !u._lmSpawnReady() && joins() === 0 &&
            u._lmElStartupStage() === 'no-valid-border', [wire.join(), u._lmElStartupStage()].join());
        border();
        check('    ... local join send refusal leaves _lmSpawnGen unset at spawn-not-sent',
            joins() === 1 && u._lmSpawnGen !== u.connectionGeneration && u._lmElStartupStage() === 'spawn-not-sent',
            [joins(), u._lmElStartupStage()].join());
        permitJoin = true;
        border();
        check('    ... repeated border retries failed initial spawn once and reaches waiting-owned-id',
            joins() === 2 && u._lmSpawnGen === u.connectionGeneration && u._lmElStartupStage() === 'waiting-owned-id',
            [joins(), u._lmElStartupStage()].join());
        const beacon = new DataView(new Uint8Array([240, 0x4c, 0x57]).buffer);
        u.handleMessage(beacon);
        u.handleMessage(beacon);
        border();
        check('    ... duplicate beacon and repeated border do not duplicate join; single 240 reply',
            joins() === 2 && wire.filter((op) => op === 240).length === 1);
        check('    ... first-life type 62 does not authorize auto-spawn and unit is not active',
            u._lm102Kind(62) === '' && u.active !== true);
        const cap = new DataView(Uint8Array.from(Buffer.concat([Buffer.from([99, 128, 0, 0, 0]), Buffer.from('SERVER\0Room has maximum 10 players. You can spectate.\0')])).buffer);
        /* inside 4000ms first-join window (+500ms, +1900ms) with no notice yet: repeated manual respawn does not duplicate */
        const reqT = u._lmLastSpawnReq;
        u._lmLastSpawnReq = Date.now() - 500;
        u.respawn();
        const at500 = joins() === 2 && !u._lmManualPend();
        u._lmLastSpawnReq = Date.now() - 1900;
        u.respawn();
        check('    ... explicit respawn during 4s initial pending (+500/+1900ms) sends no duplicate join or manual timer',
            at500 && joins() === 2 && !u._lmManualPend(), [at500, joins(), u._lmManualPend()].join());
        u.handleMessage(cap);
        check('    ... capacity notice recorded cleanly before deadline timer fires',
            u._lmElSpawnNotice && u._lmElSpawnNotice.kind === 'capacity');
        u._lmElSpawnNotice = null;
        u._lmLastSpawnReq = Date.now() - 4001;
        u.respawn();
        const after4s = joins() === 3 && u._lmLastSpawnReq >= reqT;
        /* immediately repeating inside 2s cooldown does not send a 4th join synchronously */
        u.respawn();
        check('    ... after 4000ms window and cooldown, explicit respawn retries once and honors 2s cooldown',
            after4s && joins() === 3, [after4s, joins(), u._lmLastSpawnReq - reqT].join());
        const tId = u._lmElStartupTimer;
        const entry = tId != null ? e.timers.get(tId) : undefined;
        if (entry) { e.timers.delete(tId!); entry.fn(); }
        check('    ... 4000ms startup deadline warns once without opcode 102 and sends no extra join',
            entry && entry.ms === 4000 && c.warnings.length === 1 && u.annoucementTold === true && joins() === 3,
            [entry && entry.ms, c.warnings.length, joins()].join());
        u.annoucementTold = false;
        u._lmArmElStartupNotice();
        u.closeConnection();
        check('    ... closeConnection clears startup timer and notice', u._lmElStartupTimer === null && e.timers.size === 0, [u._lmElStartupTimer, e.timers.size].join());
    }
    /* EL alive-unplaced stage, 25s expired dead focus clear in _lmAdoptOwn, and normal post-first-life auto-respawn */
    const e2 = realEnv(), c2 = e2.ctx;
    Object.assign(e2.LM, { play: true, integrity: false, isLegendWorld: true, serverType: 'expandingland', mapOffsetFixed: true });
    Object.assign(c2.application, { customSkinsCache: {}, loadSkin() { } });
    const u2 = c2.addBox();
    if (!u2) {
        check('EL _lmAdoptOwn fixture: player created', false);
    } else {
        let j2 = 0; u2.sendMessage = (v: DataView) => { if (v.getUint8(0) === 0) j2++; return true; };
        u2.socket.readyState = 1; u2.socket.onopen!(); u2.connectionOpened = true; u2.clientKey = 7; u2.mapOffsetFixed = true;
        u2._lmServerType = 'expandingland';
        u2._lmSpawn('hello');
        j2 = 0;
        u2._lmFocusOnSpawn = true; u2._lmFocusWait = 1; u2._lmWantFocusAt = Date.now() - 25000;
        const ownId = u2.newID(501);
        const ownCell = { id: ownId, spectator: u2.number, _lmGen: u2.connectionGeneration, removed: false, isFood: false, color: '#fff', skin: '' };
        u2._lmOwnAdd(ownId);
        u2._lmAdoptOwn(ownCell);
        const expiredCleared = u2.active === true && u2._lmLife === 1 &&
            (u2._lmFocusOnSpawn as boolean) === false && u2._lmFocusWait === 0 && u2._lmWantFocusAt === 0 && u2._lmFocusClaimed === true;
        u2.mapOffsetFixed = false;
        const stageUnplaced = u2._lmElStartupStage();
        u2.mapOffsetFixed = true;
        const stageAlive = u2._lmElStartupStage();
        u2._lmOwnClear();
        u2.terminate('death');
        u2._lmDeadIdle = true;
        u2._lmUnitSync('death');
        c2.defaultmapsettings.mbAutoRespawn = true;
        u2._lmLastSpawnReq = Date.now() - 5000;
        u2._lmSpawn('auto');
        check('    ... _lmAdoptOwn clears >=25s EL expired focus, reports alive-unplaced vs alive, and normal death auto-respawn works',
            expiredCleared && stageUnplaced === 'alive-unplaced' && stageAlive === 'alive' && j2 === 1,
            [expiredCleared, stageUnplaced, stageAlive, j2].join());
        u2.closeConnection();
    }
}
for (const refuse of [254, 255, -1]) {
    const e = realEnv(), c = e.ctx;
    Object.assign(e.LM, { play: true, integrity: false, isLegendWorld: true, serverType: 'expandingland', mapOffsetFixed: true });
    const u = c.addBox();
    if (!u) { check('EL handshake refusal fixture ' + refuse, false); continue; }
    const sent: number[][] = [];
    u.sendMessage = (v: DataView) => { sent.push(Array.from(new Uint8Array(v.buffer, v.byteOffset, v.byteLength))); return v.getUint8(0) !== refuse; };
    u.socket.readyState = 1;
    u.socket.onopen!();
    check('EL handshake refusal ' + refuse + ': opened=' + (refuse === -1) + ', wires=' + (refuse === 254 ? 1 : 2),
        u.connectionOpened === (refuse === -1) && sent.length === (refuse === 254 ? 1 : 2) &&
        (refuse === -1 ? !u.socketErrorTimer : !!u.socketErrorTimer) &&
        sent[0].join() === '254,6,0,0,0' && (sent.length < 2 || sent[1].join() === '255,1,0,0,0') &&
        u._lm102Kind(62) === '' && u._lm102Kind(11) === '');
    u.closeConnection();
}
{
    const e = realEnv(), c = e.ctx;
    Object.assign(e.LM, { play: true, integrity: false, isLegendWorld: true, serverType: 'expandingland', mapOffsetFixed: true });
    const u = c.addBox();
    if (!u) {
        check('EL handshake failure fixture: player created', false);
    } else {
        const sent: number[][] = [];
        u.sendMessage = (v: DataView) => { sent.push(Array.from(new Uint8Array(v.buffer, v.byteOffset, v.byteLength))); return v.getUint8(0) !== 255; };
        const s1 = u.socket; s1.readyState = 1;
        s1.onopen!();
        const errId = u.socketErrorTimer;
        const errEntry = errId != null ? e.timers.get(errId) : null;
        check('EL handshake failure: opcode 255 refusal leaves connectionOpened false, spawn not ready, 1 error timer',
            !u.connectionOpened && !u._lmSpawnReady() && errId != null && !!errEntry && sent[0].join() === '254,6,0,0,0' && sent[1].join() === '255,1,0,0,0',
            [u.connectionOpened, errId, sent.map((a) => a.join()).join('|')].join());
        u.sendMessage = (v: DataView) => { sent.push(Array.from(new Uint8Array(v.buffer, v.byteOffset, v.byteLength))); return true; };
        u.connect();
        const s2 = u.socket; s2.readyState = 1; s2.onopen!();
        if (errEntry) errEntry.fn();
        check('    ... stale error callback after reconnect does not close replacement socket; clean handshake opens',
            u.socket === s2 && !s2.closed && u.connectionOpened === true, [u.socket === s2, !!s2.closed, u.connectionOpened].join());
        u.closeConnection();
    }
}

/* 26. spawn requests of a unit by kind (real spect.js: opcode 242, 102, 103, respawn, the login popup)
 * with real agar.io 102 packets, encoded and decoded by the page's protobuf schema (lib/protobuf.min.js,
 * LMexpress/proto.decoder.js, ogario.v4.js decodeMobileData / decodeCompressedMobileData): the first
 * spawn (hello), the login answer, Background auto-respawn (game over, type 62), reconnect and manual
 * respawn are told apart; pong, disconnect, unrelated and unreadable 102s spawn nothing; with
 * Background auto-respawn off a manual respawn still spawns and a background death stays dead, also
 * through a reconnect; a manual respawn on an open socket before its handshake waits for the hello; one
 * unit holds the other account's login, a guest never logs in (also on 103); a login popup's
 * cancellation, timeout, removal and slot reuse release it and a late answer goes nowhere; a unit's own
 * death without a game over auto-respawns once after LM_MB_AUTORESP_FALLBACK_MS (26e), or at the first
 * ms the 2 s limit allows when that is later, a game over inside the limit keeping that one recovery,
 * and a spawn request that did not go out (alive, socket not open, no client key) counts for nothing. */
async function sec26() {
    const R = path.join(__dirname, '..', '..');
    interface PcCtx {
        window?: PcCtx;
        console: { log(): void; warn(): void; error(): void };
        Uint8Array: typeof Uint8Array;
        ArrayBuffer: typeof ArrayBuffer;
        DataView: typeof DataView;
        Array: typeof Array;
        Object: typeof Object;
        Math: typeof Math;
        String: typeof String;
        Number: typeof Number;
        Promise: typeof Promise;
        Error: typeof Error;
        TypeError: typeof TypeError;
        RangeError: typeof RangeError;
        Blob: typeof Blob;
        Response: typeof Response;
        DecompressionStream: unknown;
        setTimeout: typeof setTimeout;
        clearTimeout: typeof clearTimeout;
        mesega?: { encode: (o: Record<string, unknown>) => { finish(): Uint8Array } };
        __inner?: { encode: (o: Record<string, unknown>) => { finish(): Uint8Array } };
        decodeMobileData?: (b: Uint8Array) => { uncompressedData?: { type?: number }; [k: string]: unknown } | null;
        decodeCompressedMobileData?: (b: Uint8Array) => Promise<unknown>;
    }
    const pc: PcCtx = { console: { log() { }, warn() { }, error() { } }, Uint8Array, ArrayBuffer, DataView, Array, Object, Math, String, Number, Promise, Error, TypeError, RangeError,
        Blob, Response, DecompressionStream: (globalThis as { DecompressionStream?: unknown }).DecompressionStream, setTimeout, clearTimeout };
    pc.window = pc;
    vm.createContext(pc);
    const decP = src.indexOf('protobuf.parse(proto, { keepCase: true })'), decA = decP < 0 ? -1 : src.lastIndexOf('\n', decP) + 1, decB = block('function decodeMobileData(data) {', decA);
    const inflate = block('window.decodeCompressedMobileData = function (bytes) {');
    if (decA < 0 || !decB || !inflate) { check('26. ogario.v4.js decodeMobileData / decodeCompressedMobileData found', false); return; }
    vm.runInContext(fs.readFileSync(path.join(R, 'LMexpress', 'vendor', 'protobuf.min.js'), 'utf8'), pc);
    vm.runInContext(_lmReadSource(path.join(R, 'LMexpress', 'proto.decoder.js')), pc);
    vm.runInContext(src.slice(decA, src.indexOf(decB, decA) + decB.length) + '\n' + inflate + ';\nwindow.decodeMobileData = decodeMobileData; window.__inner = compressed;', pc);
    const p102 = (type: number): DataView => { const enc = pc.mesega!.encode({ contentType: 1, uncompressedData: { type } }).finish(); const b = new Uint8Array(enc.length + 1); b[0] = 102; b.set(enc, 1); return new DataView(b.buffer); };
    const z102 = (type: number): DataView => {
        const z = zlib.deflateSync(Buffer.from(pc.__inner!.encode({ type }).finish()));
        const enc = pc.mesega!.encode({ contentType: 2, compressedData: new Uint8Array(z) }).finish(); const b = new Uint8Array(enc.length + 1); b[0] = 102; b.set(enc, 1); return new DataView(b.buffer);
    };
    const raw = (...bytes: number[]): DataView => new DataView(Uint8Array.from(bytes).buffer);
    {
        const t = pc.decodeMobileData!(new Uint8Array(p102(62).buffer, 1));
        check('26. fixture: a 102 game over decodes as type 62 with the page\'s schema', t && t.uncompressedData && t.uncompressedData.type === 62);
    }
    const e = realEnv();
    const c = e.ctx;
    Object.assign(c, { ogarcopythelb: {}, core: null, played: 0, play: () => { c.played = (c.played || 0) + 1; } });
    vm.runInContext('Object.assign(application, {' + mbMethods.map((m) => m[1]).join(',\n') + '}); application.hideMenu = function () {};', c);
    c.defaultmapsettings.multiboxAmount = 3;
    c.defaultmapsettings.mbAutoRespawn = true;
    c.legendmod.play = true;
    c.legendmod.clientVersionString = '3.708';
    c.FB = { login() { } }; c.facebookRelogin = () => true;
    Object.assign(c.master, { context: 'google', accessTokenFB: null, accessTokenFBAt: 0, facebookLogin() { c.popups = (c.popups || 0) + 1; } });
    c.decodeMobileData = pc.decodeMobileData!;
    /* the inflates under way (DecompressionStream promises): idle() waits until every one has settled and
     * its reactions ran, instead of polling the clock. The caller gets a promise that settles as the real
     * one (a rejection it leaves unhandled is still an unhandled rejection) */
    const inflight = new Set<object>();
    c.decodeCompressedMobileData = function (b: Uint8Array) {
        const tok = {};
        inflight.add(tok);
        return pc.decodeCompressedMobileData!(b).then((v: unknown) => { inflight.delete(tok); return v; }, (err: unknown) => { inflight.delete(tok); throw err; });
    };
    const turn = () => new Promise<void>((r) => setImmediate(r));
    const idle = async (_until?: () => boolean) => {
        const t0 = Date.now();
        do {
            while (inflight.size && Date.now() - t0 < 10000) await turn();
            for (let i = 0; i < 3; i++) await turn(); /* the reactions, and any inflate they start */
        } while (inflight.size && Date.now() - t0 < 10000);
        if (inflight.size) throw new Error('26. ' + inflight.size + ' inflate(s) still under way after 10 s');
    };
    let clock = 1e6;
    class FakeDate extends Date { }
    FakeDate.now = () => clock;
    c.Date = FakeDate as unknown as DateConstructor;
    const later = (ms: number) => { clock += ms; };
    e.app.mbEnable();
    const p3 = e.app.mbAddPlayer()!, p2 = c.lmMbPlayers.get(2)!;
    const spy = (u: SpectMock) => { u.tokens = []; u.nicks = 0; u.sendFbToken = (tk: string) => { u.tokens!.push(tk); u.accessTokenSent = true; }; u.handleSendNick = () => { u.nicks = (u.nicks || 0) + 1; return true; }; };
    spy(p2); spy(p3);
    /* open: onopen (254 / 255); keys: as opcode 241; hello: opcode 242 */
    const open = (u: SpectMock) => { u.socket.readyState = 1; u.socket.onopen!(); u.protocolKey = 5; u.clientKey = 7; };
    const hello = (u: SpectMock) => { u.handleMessage(new DataView(Uint8Array.of(242, 0, 0, 0, 0).buffer)); };
    const drop = (u: SpectMock) => { u.socket.readyState = 3; u.socket.closed = true; u.socket.onclose!(); const rt = u.reconnectTimer != null ? e.timers.get(u.reconnectTimer) : undefined; if (rt) { e.timers.delete(u.reconnectTimer!); rt.fn(); } };
    const waits = () => [...e.timers.entries()].filter(([, t]) => t.ms === 60000);
    open(p2); hello(p2);
    check('26. P2 holds the login (no cached token): it waits for the popup, no spawn yet', c.MultiPending === p2 && c.popups === 1 && p2.nicks === 0 && c.lmMbPlayers.tokenSlot === 2, [c.popups, p2.nicks].join());
    open(p3); hello(p3);
    check('    ... P3 plays as guest: its hello is its first spawn (one request), no token, no popup', p3.nicks === 1 && p3.tokens!.length === 0 && c.popups === 1);
    later(3000);
    p2.handleMessage(p102(33)); p2.handleMessage(p102(31));
    check('    ... P2 waiting: an unrelated 102 (33) and a pong (31) spawn nothing (any 102 spawned it as guest under its open login)', p2.nicks === 0, p2.nicks);
    p2.respawn();
    check('    ... a manual respawn of P2 while its popup is open waits for the login answer', p2.nicks === 0);
    c.master.accessTokenFB = 'fresh'; c.master.accessTokenFBAt = clock;
    c.MultiTokenReady(c.MultiPending, true); c.MultiPending = null;
    p2.handleMessage(p102(11));
    check('    ... the answer is sent on P2\'s socket, the server\'s login answer (102 type 11) spawns it once', p2.tokens!.join() === 'fresh' && p2.nicks === 1, p2.tokens!.join() + ' / ' + p2.nicks);
    later(500); p2.handleMessage(p102(11));
    check('    ... a second login answer within 2 s: no second spawn', p2.nicks === 1);
    /* P3 lived and died (its game over comes as a 102). relive: one more life of it that ended (a game
     * over is a death's only once a life came after the last spawn request: a repeated one is not) */
    const relive = (u: SpectMock) => { u.active = true; u._lmLife = (u._lmLife || 0) + 1; u._lmHasSpawned = true; u.active = false; LC.put(c.lmMbPlayers, u); };
    p3._lmHasSpawned = true; p3.active = false;
    const n3 = p3.nicks!;
    for (const pk of [raw(102), raw(102, 0xff, 0xff, 0xff, 0xff), raw(102, 0x12, 0x05, 1, 2), p102(31), p102(20), p102(34), p102(22), p102(75), p102(11 + 1000)]) { later(3000); p3.handleMessage(pk); }
    check('    ... P3: empty, unreadable, truncated, pong, disconnect, server offline, no proper response, wallet and unknown 102s never spawn', p3.nicks === n3, p3.nicks! - n3);
    later(3000); p3.handleMessage(p102(62));
    check('    ... the game over (102 type 62) with Background auto-respawn on: one auto-respawn', p3.nicks === n3 + 1, p3.nicks! - n3);
    later(500); p3.handleMessage(p102(62));
    check('    ... a second game over within 2 s: none', p3.nicks === n3 + 1);
    c.defaultmapsettings.mbAutoRespawn = false;
    relive(p3); later(3000); p3.handleMessage(p102(62));
    check('    ... Background auto-respawn off: the game over spawns nothing, P3 waits dead', p3.nicks === n3 + 1 && p3._lmDeadIdle === true);
    p3.respawn();
    check('    ... a manual respawn (Tab / roster) still spawns it', p3.nicks === n3 + 2);
    relive(p3); later(3000); p3.handleMessage(p102(62));
    drop(p3); open(p3); hello(p3);
    check('    ... dead in the background, then its socket drops and reconnects: no spawn on the new socket (it came back alive on every reconnect)', p3.nicks === n3 + 2 && !!p3.socket, p3.nicks! - n3);
    p3.respawn();
    check('    ... the player respawns it on the new socket: it spawns', p3.nicks === n3 + 3);
    drop(p3); open(p3); hello(p3);
    check('    ... not dead (a requested life) when the socket drops: the reconnect spawns it again', p3.nicks === n3 + 4, p3.nicks! - n3);
    relive(p3); later(3000); p3.handleMessage(p102(62));
    drop(p3); open(p3);
    const req = p3._lmLastSpawnReq;
    p3.respawn();
    check('    ... a manual respawn on an open socket before its hello (242): nothing sent, the 2 s limit not taken', p3.nicks === n3 + 4 && p3._lmLastSpawnReq === req);
    hello(p3);
    check('    ... its hello spawns it once (the respawn was asked for, also with Background auto-respawn off)', p3.nicks === n3 + 5, p3.nicks! - n3);
    c.defaultmapsettings.mbAutoRespawn = true;
    /* a compressed game over: decided once inflated, only for its socket (the new one's hello spawns
     * it once; its next death's compressed game over then auto-respawns it once) */
    later(3000); relive(p3);
    c.lmCounters = { n: {}, inc(k: string) { this.n[k] = (this.n[k] || 0) + 1; } };
    p3.handleMessage(z102(62));
    c.performance = { now: () => 4242 };
    p3.connect(); open(p3); hello(p3);
    delete c.performance;
    const clk = p3._lmServerClock;
    check('    ... AP-04: the hello (242) keeps the monotonic anchor of the main connection (generation, server ms, performance.now())',
        !!clk && clk.generation === p3.connectionGeneration && clk.serverMs === 0 && clk.receivedMono === 4242, JSON.stringify(clk));
    relive(p3); later(3000);
    p3.handleMessage(z102(62));
    await idle();
    check('    ... a compressed game over (contentType 2) auto-respawns once; the one of a socket replaced before it was inflated: nothing', p3.nicks === n3 + 7, p3.nicks! - n3);
    check('    ... AP-01: the stale inflate is counted once (obsoleteAsyncProto), the current one not', c.lmCounters!.n.obsoleteAsyncProto === 1, JSON.stringify(c.lmCounters!.n));
    delete c.lmCounters;
    {
        /* AP-17 / AP-14: opcode 160 / 180 cut short on a unit: nothing read, kept, logged or thrown */
        const n7 = p3.nicks, br = c.legendmod.battleRoyale, logs: string[] = [], log0 = c.console.log;
        let thrown: unknown = null;
        c.console.log = (...a: unknown[]) => { logs.push(a.join(' ')); };
        try { for (const pk of [raw(160), raw(160, 1, 2), raw(180), raw(180, 1, 0, 0, 0, 0, 0, 0, 0, 2, 0, 65)]) p3.handleMessage(pk); } catch (e160: unknown) { thrown = e160; }
        c.console.log = log0;
        check('    ... AP-17 / AP-14: cut opcode 160 and 180 on a unit: no throw, no state change, no raw bytes logged',
            !thrown && p3.nicks === n7 && c.legendmod.battleRoyale === br && logs.length === 0, (thrown && (thrown as { message?: unknown }).message) || logs.join(' | '));
    }
    {
        /* AP-23: a unit's send counted by the protocol inventory as the main one's (ws-client
         * sendMessage): once, after it went out, with the key byte 0 was enciphered with; off: never */
        const seen: Array<[boolean, number, number]> = [];
        c.lmProtocolAudit = { sent(lm: unknown, m: DataView, k: number) { seen.push([lm === p3, (m.getUint8(0) ^ k) & 255, k]); } };
        const offOk = p3.sendAction(18);
        const offSeen = seen.length;
        c._lmProtocolAuditEnabled = true;
        const k0 = p3.clientKey, ciph = !!(p3.connectionOpened && p3.integrity);
        const onOk = p3.sendAction(18);
        c._lmProtocolAuditEnabled = false; delete c.lmProtocolAudit;
        check('    ... AP-23: a unit\'s sent message is counted once with its key (plain opcode back), nothing while the inventory is off',
            offOk && onOk && offSeen === 0 && seen.length === 1 && seen[0][0] && seen[0][1] === 18 && seen[0][2] === (ciph ? k0 : 0) && (!ciph || p3.clientKey !== k0), JSON.stringify(seen));
    }
    {
        /* the main player on Facebook, P2 (the login holder) without a cached Google token, and no
         * Google login button (#gplusLogin, as master-oauth.js checks): its hello throws nothing, leaves
         * no login wait (MultiPending, its 60 s timer) and plays it as guest once */
        const keep = { context: c.master.context, tok: c.master.accessTokenGPlus, doc: c.document };
        later(3000); drop(p2); open(p2);
        Object.assign(c.master, { context: 'facebook', accessTokenGPlus: null });
        c.document = { getElementById: () => null };
        const n0 = p2.nicks!, w0 = waits().length;
        let thrown: unknown = null;
        try { hello(p2); } catch (eg: unknown) { thrown = eg; }
        check('    ... no Google login button: P2\'s hello throws nothing, no login wait is left, P2 plays as guest once',
            !thrown && c.MultiPending === null && waits().length === w0 && p2.nicks === n0 + 1, [thrown && (thrown as { message?: unknown }).message, c.MultiPending === p2, waits().length - w0, p2.nicks! - n0].join(' / '));
        Object.assign(c.master, { context: keep.context, accessTokenGPlus: keep.tok });
        if (keep.doc === undefined) delete c.document; else c.document = keep.doc;
    }
    {
        /* Idea 01 2.1 / Idea 10: a unit's board rows keep the id as sent (wireId, hasWireId) beside id
         * ('isPlayer' on its own row); a raw 54's rows start after its u16 header, which the inventory
         * gets with the whole board; each 69 record's last byte with its rank and ghost; off: untouched */
        const keep = { leaderboard: p3.leaderboard, friends: p3.friends, playerPosition: p3.playerPosition, ghostCells: p3.ghostCells, _lmGhostTime: p3._lmGhostTime };
        const dv = (b: number[]) => new DataView(Uint8Array.from(b).buffer);
        const seen: string[] = [];
        c.lmProtocolAudit = { add() { }, lb54(_u: unknown, v: number) { seen.push('h' + v); }, lb54Board(u: unknown, v: number, n: number, own: number, fr: number) { seen.push([u === p3, v, n, own, fr].join()); },
            ghostByte(u: unknown, v: number, k: number, g: unknown) { seen.push([u === p3, v, k, g === p3.ghostCells[k]].join()); } };
        p3.GhostFix = () => { };
        p3.handleMessage(dv([53, 6, 97, 0, 0, 0, 0, 0, 12, 9, 0, 0, 0, 2, 98, 0]));
        const r53 = p3.leaderboard.map((r) => [r.id, r.wireId, r.hasWireId].join('/')).join(' ');
        p3.handleMessage(dv([54, 7, 0, 22, 97, 0, 5, 0, 0, 0, 28, 1, 0, 0, 0]));
        const r54 = p3.leaderboard.map((r) => [r.nick, r.id, r.wireId, r.hasWireId, r.isFriend].join('/')).join(' ');
        const off = seen.length;
        c._lmProtocolAuditEnabled = true;
        p3.handleMessage(dv([54, 7, 0, 22, 97, 0, 5, 0, 0, 0, 28, 1, 0, 0, 0]));
        p3.handleMessage(dv([53, 6, 97, 0, 5, 0, 0, 0]));
        p3.handleMessage(dv([69, 2, 0, 1, 0, 0, 0, 2, 0, 0, 0, 100, 0, 0, 0, 0xa5, 3, 0, 0, 0, 4, 0, 0, 0, 50, 0, 0, 0, 0x3c]));
        c._lmProtocolAuditEnabled = false; delete c.lmProtocolAudit; delete p3.GhostFix;
        Object.assign(p3, keep);
        check('    ... a unit\'s board: wire id beside id (0 sent is an id, none without flag 4), the own row keeps \'isPlayer\' with its wire id',
            r53 === '0/0/true isPlayer/9/true 0/0/false', r53);
        check('    ... a unit\'s raw 54: its rows after the u16 header', r54 === 'a/5/5/true/true ' + (p3.playerNick == null ? '' : p3.playerNick) + '/isPlayer/1/true/true', r54);
        check('    ... with the inventory on: the 54 header, then its whole board (rows, own row, friends), each 69 record\'s byte, rank and ghost; off: nothing',
            off === 0 && seen.join(' ') === 'h7 true,7,2,2,2 true,165,0,true true,60,1,true', seen.join(' '));
    }
    {
        /* OP-R01/02/03: a unit's 53 / raw 54 board is read whole before it replaces the old one (as the
         * main connection): names (UTF-8, empty, not UTF-8: empty), wire ids (0 sent, none), the own row;
         * a whole board without an own row is rank 0; a cut header, a name without its 0, an id flag
         * without its 4 bytes or a later row cut short keeps the previous rows, friends and rank, is
         * counted as unreadable and never reaches the inventory's board (its raw header still does) */
        const keep = { leaderboard: p3.leaderboard, friends: p3.friends, playerPosition: p3.playerPosition, playerNick: p3.playerNick, _lmDecodeErrors: p3._lmDecodeErrors, _lmDecodeWarnAt: p3._lmDecodeWarnAt };
        const dv = (b: number[]) => new DataView(Uint8Array.from(b).buffer);
        const rows = () => p3.leaderboard.map((r) => [r.nick, r.id, r.wireId, r.hasWireId, r.isFriend].join('/')).join(' ') + ' #' + p3.friends + ' @' + p3.playerPosition;
        const seen: string[] = [], warns: string[] = [], warn0 = c.console.warn;
        c.console.warn = (...a: unknown[]) => { warns.push(a.join(' ')); };
        c.lmProtocolAudit = { add() { }, lb54(_u: unknown, v: number) { seen.push('h' + v); }, lb54Board(u: unknown, v: number, n: number, own: number, fr: number) { seen.push([u === p3, v, n, own, fr].join()); } };
        c._lmProtocolAuditEnabled = true;
        p3.playerNick = 'me';
        let thrown: unknown = null;
        const feed = (b: number[]) => { try { p3.handleMessage(dv(b)); } catch (er: unknown) { thrown = thrown || er; } return rows(); };
        /* 'a' wire id 0, 'α' (UTF-8) no flag 4, '' id 7, own row (friend) id 9 */
        const body = [6, 97, 0, 0, 0, 0, 0, 2, 0xce, 0xb1, 0, 6, 0, 7, 0, 0, 0, 28, 9, 0, 0, 0];
        const want = 'a/0/0/true/false α/0/0/false/false /7/7/true/false me/isPlayer/9/true/true #1 @4';
        const v53 = feed([53].concat(body)), v54 = feed([54, 3, 0].concat(body));
        check('    ... OP-R01: a unit\'s whole 53 and raw 54: names (UTF-8, empty), wire ids (0 sent, none without flag 4), own row \'isPlayer\', friends, rank',
            v53 === want && v54 === want, v53 + ' | ' + v54);
        const noSelf = feed([53, 2, 98, 0]), self54 = feed([54, 1, 0, 8]), empty54 = feed([54, 1, 0]), self53 = feed([53, 8]), empty53 = feed([53]);
        check('    ... OP-R02: own row, then a whole board without it, then an empty one: rank 0 each time (53 and 54)',
            noSelf === 'b/0/0/false/false #0 @0' && self54 === 'me/isPlayer/0/false/false #0 @1' && empty54 === ' #0 @0' && self53 === 'me/isPlayer/0/false/false #0 @1' && empty53 === ' #0 @0',
            [noSelf, self54, empty54, self53, empty53].join(' | '));
        const bad = feed([53, 6, 0xff, 0xfe, 0, 5, 0, 0, 0, 6, 98, 0, 6, 0, 0, 0]);
        check('    ... a whole name that is no UTF-8: an empty name, the rows after it read in place', bad === '/5/5/true/false b/6/6/true/false #0 @0', bad);
        feed([53, 22, 97, 0, 5, 0, 0, 0, 28, 1, 0, 0, 0]);
        const ref = p3.leaderboard, snap = rows(), e0 = p3._lmDecodeErrors || 0, s0 = seen.length;
        p3._lmDecodeWarnAt = 0;
        const cuts = [[54], [54, 1], [53, 2, 65], [54, 1, 0, 2, 65, 66], [53, 0, 4, 1], [53, 0, 4, 1, 2], [53, 0, 4, 1, 2, 3],
            [53, 6, 97, 0, 5, 0, 0, 0, 6, 98, 0, 1, 0], [53, 30, 97, 0, 5, 0, 0, 0, 2, 98], [54, 4, 0, 28, 1, 0, 0, 0, 4, 9]];
        const kept = cuts.map((b) => feed(b) === snap && p3.leaderboard === ref);
        const cutSeen = seen.slice(s0).join(' '), errs = (p3._lmDecodeErrors || 0) - e0;
        c._lmProtocolAuditEnabled = false; delete c.lmProtocolAudit; c.console.warn = warn0;
        Object.assign(p3, keep);
        check('    ... OP-R01/03: a cut header, a name without its 0, 1-3 bytes of an id, a later row cut short: the previous rows, friends and rank kept, no throw',
            snap === 'a/5/5/true/true me/isPlayer/1/true/true #2 @2' && kept.every(Boolean) && !thrown, kept.join() + ' ' + snap + ' ' + (thrown && (thrown as { message?: unknown }).message));
        check('    ... each cut board counted as unreadable (one warning a minute), none in the inventory\'s boards (raw headers only)',
            errs === cuts.length && cutSeen === 'h1 h4' && warns.length === 1 && seen.slice(0, s0).join(' ') === 'h3 true,3,4,4,1 h1 true,1,1,1,0 h1 true,1,0,0,0',
            errs + ' / ' + cutSeen + ' / ' + seen.slice(0, s0).join(' ') + ' / ' + warns.length);
    }
    {
        /* AP-23: incoming raw opcodes and decoded 102 types of a unit and a spectator, counted by the
         * real inventory (profiler.js) under their roles; off: the audit object is never touched */
        interface AuditProtoStats { count: number; field: string; fields: string[]; }
        interface AuditRow { mode: string; role: string; layer: string; op: number; count: number; min: number | null; max: number | null; }
        interface AuditReport { rows: AuditRow[]; roles: unknown; proto: Record<number, AuditProtoStats>; }
        interface AuditMock { reset(): void; report(): AuditReport; add(u: unknown, layer: string, op: number, n?: number | null): void; protoFields(u: unknown, t: number, m: unknown): void; }
        const pf = _lmReadSource(path.join(R, 'LMexpress', 'engine', 'core', 'world', 'profiler.js')).replace(/\r\n/g, '\n');
        const a0 = pf.indexOf('    window.lmProtocolAudit = (function () {'), a1 = pf.indexOf('\n    })();', a0);
        Object.assign(c, { Uint32Array, Float64Array });
        const sp = vm.runInContext('new Spect()', c) as SpectMock;
        const lm = c.legendmod, keep = { serverType: lm.serverType, gameMode: lm.gameMode, isLegendWorld: lm.isLegendWorld, ws: lm.ws };
        const n0 = p3.nicks;
        let touched = 0;
        c.lmProtocolAudit = new Proxy({}, { get() { touched++; return () => { touched++; }; }, has() { touched++; return false; } }) as unknown as Record<string, unknown>;
        const feed = async () => {
            for (const u of [p3, sp]) { u.handleMessage(raw(5, 1, 2)); u.handleMessage(p102(33)); }
            p3.handleMessage(z102(34));
            await idle();
        };
        await feed();
        check('    ... AP-23 off: raw, decoded and inflated 102 packets on a unit and a spectator never touch the audit object', touched === 0, touched);
        vm.runInContext(pf.slice(a0, a1 + 10), c);
        const P = c.lmProtocolAudit as unknown as AuditMock;
        Object.assign(lm, { serverType: 'agario', gameMode: ':ffa', isLegendWorld: false, ws: 'wss://live-arena-x.agar.io:443' });
        c._lmProtocolAuditEnabled = true;
        await feed();
        const rep = P.report();
        const rows = rep.rows.map((r) => r.mode + ' ' + r.role + ' ' + r.layer + ' ' + r.op + ' ' + r.count + ' ' + r.min + ' ' + r.max).sort();
        const roles = JSON.stringify(rep.roles), la = p102(33).byteLength, lb = z102(34).byteLength;
        const want = [':ffa spect proto 33 1 null null', ':ffa spect raw 102 1 ' + la + ' ' + la, ':ffa spect raw 5 1 3 3',
            ':ffa unit proto 33 1 null null', ':ffa unit proto 34 1 null null', ':ffa unit raw 102 2 ' + Math.min(la, lb) + ' ' + Math.max(la, lb),
            ':ffa unit raw 5 1 3 3'].sort();
        check('    ... AP-23 on: a unit\'s and a spectator\'s raw opcodes and decoded (also inflated) 102 types counted once each under their roles',
            rows.join('|') === want.join('|') && roles === '{"unit":{"raw":3,"proto":2},"spect":{"raw":2,"proto":1}}' &&
            JSON.stringify(Object.keys(rep.proto).sort()) === '["33","34"]' && rep.proto[33].count === 2 && rep.proto[34].count === 1,
            rows.join('|') + ' ' + roles + ' ' + JSON.stringify(rep.proto));
        P.reset();
        lm.ws = 'wss://replay-x.agar.io';
        await feed();
        const r1 = P.report().rows.length;
        lm.ws = 'wss://live-arena-x.agar.io:443'; lm.isLegendWorld = true;
        await feed();
        const r2 = P.report().rows.length;
        lm.isLegendWorld = false; lm.serverType = 'private';
        await feed();
        check('    ... AP-23 on: a unit and a spectator of a replay, a Legend World or a private server: nothing counted (the main connection decides)',
            r1 === 0 && r2 === 0 && P.report().rows.length === 0 && Object.keys(P.report().proto).length === 0, [r1, r2, P.report().rows.length].join());
        c._lmProtocolAuditEnabled = false; delete c.lmProtocolAudit;
        Object.assign(lm, keep);
        check('    ... AP-23: the audited packets (an opcode 5, unrelated 102s) spawned nothing', p3.nicks === n0, p3.nicks! - n0);
        sp.closedByUser = true;
    }
    {
        /* AP-23: a passive spectator's compressed 102 (contentType 2), inflated by the real decoder only
         * for the real inventory while it is on: its inner type and field presence once; nothing of it
         * plays (it stays the unreadable 102 it was with the inventory off); stale, disabled, malformed
         * and beyond 4 in flight: nothing recorded, no unhandled rejection. A unit's goes on as before. */
        interface AuditProtoStats { count: number; field: string; fields: string[]; }
        interface AuditRow { mode: string; role: string; layer: string; op: number; count: number; min: number | null; max: number | null; }
        interface AuditReport { rows: AuditRow[]; roles: unknown; proto: Record<number, AuditProtoStats>; }
        interface AuditMock { reset(): void; report(): AuditReport; add(u: unknown, layer: string, op: number, n?: number | null): void; protoFields(u: unknown, t: number, m: unknown): void; }
        const pf = _lmReadSource(path.join(R, 'LMexpress', 'engine', 'core', 'world', 'profiler.js')).replace(/\r\n/g, '\n');
        const a0 = pf.indexOf('    window.lmProtocolAudit = (function () {'), a1 = pf.indexOf('\n    })();', a0);
        Object.assign(c, { Uint32Array, Float64Array });
        vm.runInContext(pf.slice(a0, a1 + 10), c);
        const P = c.lmProtocolAudit as unknown as AuditMock;
        const lm = c.legendmod, keep = { serverType: lm.serverType, gameMode: lm.gameMode, isLegendWorld: lm.isLegendWorld, ws: lm.ws };
        Object.assign(lm, { serverType: 'agario', gameMode: ':ffa', isLegendWorld: false, ws: 'wss://live-arena-x.agar.io:443' });
        /* every audit call recorded, whether or not the inventory is on (P itself ignores calls while off) */
        const rec: Array<[unknown, string, number]> = [];
        const audit = { add(u: unknown, layer: string, op: number, n?: number | null) { rec.push([u, layer, op]); P.add(u, layer, op, n); }, protoFields(u: unknown, t: number, m: unknown) { rec.push([u, 'fields', t]); P.protoFields(u, t, m); }, sent() { } };
        const protoRec = (u: unknown) => rec.filter((r) => r[0] === u && r[1] !== 'raw');
        const real = c.decodeCompressedMobileData!, held: Array<() => void> = [];
        let infl = 0, hold = false;
        c.decodeCompressedMobileData = function (b: Uint8Array) { infl++; if (!hold) return real(b); return new Promise((res, rej) => { held.push(() => real(b).then(res, rej)); }); };
        const release = () => { hold = false; held.splice(0).forEach((f) => f()); };
        const settle = idle;
        const zmsg = (m: Record<string, unknown>): DataView => {
            const z = zlib.deflateSync(Buffer.from(pc.__inner!.encode(m).finish()));
            const enc = pc.mesega!.encode({ contentType: 2, compressedData: new Uint8Array(z) }).finish(); const b = new Uint8Array(enc.length + 1); b[0] = 102; b.set(enc, 1); return new DataView(b.buffer);
        };
        const zbad = (): DataView => { const enc = pc.mesega!.encode({ contentType: 2, compressedData: Uint8Array.of(1, 2, 3, 4, 5, 6) }).finish(); const b = new Uint8Array(enc.length + 1); b[0] = 102; b.set(enc, 1); return new DataView(b.buffer); };
        const unhandled: string[] = [], onUnh = (x: unknown) => { unhandled.push(String(x && (x as { message?: unknown }).message || x)); };
        process.on('unhandledRejection', onUnh);
        c.lmCounters = { n: {}, inc(k: string) { this.n[k] = (this.n[k] || 0) + 1; } };
        const stale = () => c.lmCounters!.n.obsoleteAsyncProto || 0;
        const sp = vm.runInContext('new Spect()', c) as SpectMock;
        type Args102 = Parameters<SpectMock['_lm102']>;
        const calls: Args102[] = [], own102 = sp._lm102;
        sp._lm102 = function (this: SpectMock, ...a: Args102) { calls.push(a); return own102.apply(this, a); };
        let sideFx = 0;
        sp.handleSendNick = () => { sideFx++; return true; }; sp.sendFbToken = () => { sideFx++; }; sp.sendSpectate = () => { sideFx++; };
        const pops0 = c.popups, played0 = c.played;
        const quiet = () => sideFx === 0 && c.popups === pops0 && c.played === played0 && !sp._lmLoginAnswered && !sp._lmDeadIdle && !sp._lmHasSpawned && sp.active !== true;
        const ws61 = { type: 61, gameArenaStateField: { orderId: 7, disappeared: [1, 2] } };
        /* 1. off */
        c.lmProtocolAudit = audit; c._lmProtocolAuditEnabled = false;
        for (const pk of [zmsg(ws61), z102(62), z102(11)]) sp.handleMessage(pk);
        await settle();
        check('    ... AP-23 off: a passive spectator\'s compressed 102s (world state, game over, login answer) are never inflated, nothing recorded or played',
            infl === 0 && protoRec(sp).length === 0 && calls.length === 3 && calls.every((a) => a[0] === -1 && a.length === 1) && quiet(), [infl, protoRec(sp).length, JSON.stringify(calls), sideFx].join(' '));
        /* 2. on: one inflation, its type and fields once, no gameplay callback when it completes */
        P.reset(); rec.length = 0; calls.length = 0; infl = 0;
        c._lmProtocolAuditEnabled = true;
        sp.handleMessage(zmsg(ws61));
        const callsSync = calls.length;
        await settle();
        let rep = P.report();
        const spRows = rep.rows.filter((r) => r.role === 'spect' && r.layer === 'proto');
        check('    ... AP-23 on: one diagnostic inflation of a passive spectator\'s compressed 102: its inner type (61) and field presence counted once under spect',
            infl === 1 && spRows.length === 1 && spRows[0].op === 61 && spRows[0].count === 1 && rep.proto[61] && rep.proto[61].count === 1 &&
            rep.proto[61].field === 'gameArenaStateField' && rep.proto[61].fields.indexOf('orderId') !== -1 && rep.proto[61].fields.indexOf('disappeared') !== -1,
            infl + ' ' + JSON.stringify(spRows) + ' ' + JSON.stringify(rep.proto));
        check('    ... and its completion plays nothing: the one _lm102 call is the synchronous unreadable one of the inventory off, none after it, no stale count',
            callsSync === 1 && calls.length === 1 && calls[0][0] === -1 && calls[0].length === 1 && quiet() && stale() === 0 && ((sp._lm102Audits ?? 0) | 0) === 0,
            [callsSync, JSON.stringify(calls), stale(), sp._lm102Audits].join(' '));
        /* game over and login answer inflated for a passive spectator: counted, never played */
        rec.length = 0; calls.length = 0; infl = 0;
        sp.handleMessage(z102(62)); sp.handleMessage(z102(11));
        await settle();
        check('    ... a passive spectator\'s compressed game over and login answer: counted (62, 11), no spawn, login, death or respawn',
            infl === 2 && JSON.stringify(protoRec(sp).filter((r) => r[1] === 'proto').map((r) => r[2]).sort()) === '[11,62]' && calls.length === 2 && calls.every((a) => a[0] === -1) && quiet(),
            [infl, JSON.stringify(protoRec(sp).map((r) => r.slice(1))), JSON.stringify(calls)].join(' '));
        /* 3. the inventory turned off while it inflates: nothing recorded after */
        rec.length = 0; calls.length = 0; infl = 0; hold = true;
        sp.handleMessage(zmsg(ws61));
        c._lmProtocolAuditEnabled = false;
        release(); await settle();
        check('    ... the inventory off while a passive inflation runs: nothing recorded when it completes, no callback, no stale count',
            infl === 1 && protoRec(sp).length === 0 && calls.length === 1 && calls[0][0] === -1 && stale() === 0 && quiet() && ((sp._lm102Audits ?? 0) | 0) === 0,
            [infl, JSON.stringify(protoRec(sp).map((r) => r.slice(1))), JSON.stringify(calls), stale()].join(' '));
        /* 4. socket, generation, slot replaced or the spectator removed before it completes: dropped, counted stale */
        c._lmProtocolAuditEnabled = true;
        const cases: Array<[string, () => () => void]> = [['socket', () => { const s = sp.socket; sp.socket = { replaced: true } as unknown as SocketMock; return () => { sp.socket = s; }; }],
            ['generation', () => { const g = sp.connectionGeneration; sp.connectionGeneration = (g | 0) + 1; return () => { sp.connectionGeneration = g; }; }],
            ['slot', () => { const s = sp.slotEpoch; sp.slotEpoch = ((s ?? 0) | 0) + 1; return () => { if (s === undefined) delete sp.slotEpoch; else sp.slotEpoch = s; }; }],
            ['removed', () => { sp.closedByUser = true; return () => { sp.closedByUser = false; }; }]];
        const res4: Array<[string, boolean]> = [];
        for (const [name, swap] of cases) {
            rec.length = 0; calls.length = 0; const s0 = stale(); hold = true;
            sp.handleMessage(zmsg(ws61));
            const undo = swap();
            release(); await settle();
            res4.push([name, protoRec(sp).length === 0 && calls.length === 1 && stale() === s0 + 1 && ((sp._lm102Audits ?? 0) | 0) === 0]);
            undo();
        }
        check('    ... a passive inflation whose socket, generation, slot changed or whose spectator was removed: nothing recorded, counted once each (obsoleteAsyncProto)',
            res4.every((r) => r[1]) && quiet(), JSON.stringify(res4));
        /* 6. malformed: rejected by the decoder, swallowed, nothing played or recorded */
        rec.length = 0; calls.length = 0; infl = 0; const s6 = stale();
        sp.handleMessage(zbad()); sp.handleMessage(zbad());
        await settle(); await settle();
        check('    ... malformed compressed 102s on a passive spectator: inflation tried, no unhandled rejection, nothing recorded or played, the slots freed',
            infl === 2 && unhandled.length === 0 && protoRec(sp).length === 0 && calls.length === 2 && calls.every((a) => a[0] === -1) && stale() === s6 && quiet() && ((sp._lm102Audits ?? 0) | 0) === 0,
            [infl, unhandled.join(), JSON.stringify(protoRec(sp).map((r) => r.slice(1))), stale(), sp._lm102Audits].join(' '));
        /* 7. at most 4 in flight per spectator: a fifth and sixth are not inflated, counted dropped */
        P.reset(); rec.length = 0; calls.length = 0; infl = 0; const s7 = stale(); hold = true;
        for (let i = 0; i < 6; i++) sp.handleMessage(zmsg(ws61));
        const infl7 = infl, inFlight = sp._lm102Audits, drop7 = stale() - s7;
        release(); await settle();
        sp.handleMessage(zmsg(ws61)); await settle();
        rep = P.report();
        check('    ... 6 compressed 102s while 4 inflate: 4 inflated, 2 dropped (obsoleteAsyncProto), the 4 counted; once done the next is inflated again',
            infl7 === 4 && inFlight === 4 && drop7 === 2 && stale() === s7 + 2 && infl === 5 && rep.proto[61] && rep.proto[61].count === 5 && calls.length === 7 && quiet() && ((sp._lm102Audits ?? 0) | 0) === 0,
            [infl7, inFlight, drop7, stale() - s7, infl, rep.proto[61] && rep.proto[61].count, calls.length].join(' '));
        sp.closedByUser = true;
        /* 5. a playing unit: its compressed 102 plays once, audit on or off; metadata only when on */
        const ucalls: Args102[] = [], u102 = p3._lm102;
        p3._lm102 = function (this: SpectMock, ...a: Args102) { ucalls.push(a); return u102.apply(this, a); };
        const res5: Array<[boolean, boolean, boolean, number, string, number | undefined]> = [];
        for (const on of [false, true]) {
            c._lmProtocolAuditEnabled = on; P.reset(); rec.length = 0; ucalls.length = 0; infl = 0;
            const n5 = p3.nicks!;
            later(3000); relive(p3);
            p3.handleMessage(z102(62));
            await settle();
            const gameOver = ucalls.length === 1 && ucalls[0][0] === 62 && !!ucalls[0][1] && p3.nicks === n5 + 1;
            const meta = JSON.stringify(protoRec(p3).map((r) => r[1] + ' ' + r[2]));
            p3._lmLoginAnswered = false; ucalls.length = 0;
            later(3000); p3.handleMessage(z102(11));
            await settle();
            const login = ucalls.length === 1 && ucalls[0][0] === 11 && (p3._lmLoginAnswered as boolean) === true;
            res5.push([on, gameOver, login, infl, meta, on ? (P.report().proto[62] && P.report().proto[62].count) : P.report().rows.length]);
        }
        p3._lm102 = u102;
        check('    ... a playing unit\'s compressed game over and login answer: one callback each, the game over auto-respawns once, audit off and on alike',
            res5.every((r) => r[1] && r[2] && r[3] === 2), JSON.stringify(res5));
        check('    ... and its inflated type is recorded only with the inventory on',
            res5[0][4] === '[]' && res5[0][5] === 0 && res5[1][4] === '["proto 62","fields 62"]' && res5[1][5] === 1, JSON.stringify(res5));
        /* a unit that stopped being a player before its inflation completed: no gameplay callback */
        c._lmProtocolAuditEnabled = false; ucalls.length = 0; hold = true;
        p3._lm102 = function (this: SpectMock, ...a: Args102) { ucalls.push(a); return u102.apply(this, a); };
        later(3000); p3.handleMessage(z102(11));
        p3.player = false; release(); await settle(); p3.player = true;
        p3._lm102 = u102;
        check('    ... a unit no longer a player when its compressed 102 is inflated: no callback', ucalls.length === 0, JSON.stringify(ucalls));
        process.removeListener('unhandledRejection', onUnh);
        check('    ... AP-23: no unhandled rejection in all of the above', unhandled.length === 0, unhandled.join());
        c.decodeCompressedMobileData = real;
        c._lmProtocolAuditEnabled = false; delete c.lmProtocolAudit; delete c.lmCounters;
        Object.assign(lm, keep);
    }
    /* the guest never logs in: also not on an opcode 103 */
    const pops = c.popups;
    c.application.cacheCustomSkin = () => { };
    p3.handleMessage(raw(103));
    check('    ... a 103 on the guest P3: no login with the other account (it logged the holder out)', c.popups === pops && p3.tokens!.length === 0 && c.MultiPending === null && c.lmMbPlayers.tokenSlot === 2);
    /* the popup cancelled */
    c.master.accessTokenFB = null;
    p2.connect(); open(p2); hello(p2);
    const n2 = p2.nicks!;
    check('    ... P2 reconnects without a cached token: the popup again', c.MultiPending === p2 && c.popups === pops! + 1 && waits().length === 1);
    check('    ... the popup cancelled (lmMbLoginCancelled): released at once, its 60 s wait gone, P2 plays as guest (one spawn)', c.lmMbLoginCancelled(c.lmMbLoginReq('facebook')) === true && c.MultiPending === null && waits().length === 0 && p2.nicks === n2 + 1);
    c.master.accessTokenFB = 'late'; c.master.accessTokenFBAt = clock;
    c.MultiTokenReady(p2, true);
    check('    ... a late answer for the cancelled popup is not sent', p2.tokens!.join() === 'fresh');
    /* the popup open while P2 is removed, its slot used again */
    c.master.accessTokenFB = null;
    p2.connect(); open(p2); hello(p2);
    const asked = c.MultiPending;
    e.app.mbRemovePlayer(2);
    check('    ... P2 removed with its popup open: the login, its 60 s wait and the login slot are released', asked === p2 && c.MultiPending === null && waits().length === 0 && c.lmMbPlayers.tokenSlot === 0);
    const q2 = e.app.mbAddPlayer()!;
    spy(q2);
    c.master.accessTokenFB = 'gone'; c.master.accessTokenFBAt = clock;
    c.MultiTokenReady(asked, true);
    check('    ... slot 2 used again by a new unit: the late answer reaches neither the old nor the new one', !!q2 && q2.slotId === 2 && q2 !== p2 && p2.tokens!.join() === 'fresh' && q2.tokens!.length === 0 && q2.nicks === 0);
    check('    ... nothing pending: a late cancel does nothing', c.lmMbLoginCancelled() === false && q2.nicks === 0);
    /* sendAccessToken: marked as sent only when it can go out */
    p3.accessTokenSent = false; p3.clientKey = null;
    const sent = p3.socket.sent;
    p3.sendAccessToken('tok', 2);
    check('26b. sendAccessToken before the socket\'s cipher: nothing sent, not marked as sent (that socket never logged in)', p3.accessTokenSent === false && p3.socket.sent === sent);
    p3.clientKey = 7;
    p3.sendAccessToken('tok', 2);
    check('    ... with its cipher: sent once, marked as sent', (p3.accessTokenSent as boolean) === true && p3.socket.sent === sent + 1);
    check('26c. through all of it the guest P3 never sent a token', p3.tokens!.length === 0);
    /* 26e. the auto-respawn fallback: P3's own death on its socket (the real opcode 16 death check; its
     * world update itself stubbed as a whole one applied: true, MB-R38) waits LM_MB_AUTORESP_FALLBACK_MS for the game over (102 type 62),
     * then auto-respawns once by itself */
    c.buffer = { Buffer: (function (ab: ArrayBuffer) { return Buffer.from(ab); }) as unknown as new (ab: ArrayBuffer) => Buffer };
    p3.updateCells = () => true;
    const fb = () => [...e.timers.entries()].filter(([, t]) => t.ms === 1500);
    /* a life (its spawn and first own cell not modelled: the fixture writes the state its flags give) */
    const live = (u: SpectMock) => { u.active = true; u._lmLife = (u._lmLife || 0) + 1; u._lmHasSpawned = true; LC.put(c.lmMbPlayers, u); };
    const die = (u: SpectMock) => { later(3000); u.handleMessage(raw(16)); };
    const fire = () => fb().forEach(([id, t]) => { e.timers.delete(id); t.fn(); });
    c.defaultmapsettings.mbAutoRespawn = true;
    hello(p3); /* its socket's hello: a life only comes after it */
    live(p3); die(p3);
    let k = p3.nicks!;
    check('26e. P3 dies on its socket (opcode 16): no spawn yet, one fallback armed for 1.5 s', p3.active === false && p3._lmDeadIdle === true && fb().length === 1 && p3.nicks === k, fb().length);
    fire();
    check('    ... no game over came: one auto-respawn of its own', p3.nicks === k + 1 && fb().length === 0);
    later(3000); p3.handleMessage(p102(62));
    check('    ... the game over coming late for the same death: no second spawn (one per death)', p3.nicks === k + 1);
    live(p3); die(p3); k = p3.nicks!;
    later(200); p3.handleMessage(p102(62));
    check('    ... next life, the game over comes first: it auto-respawns once and the fallback is cancelled', p3.nicks === k + 1 && fb().length === 0);
    live(p3); die(p3); k = p3.nicks!;
    c.defaultmapsettings.mbAutoRespawn = false;
    fire();
    check('    ... Background auto-respawn turned off before the fallback: nothing', p3.nicks === k);
    live(p3); die(p3);
    check('    ... off at the death: no fallback armed', fb().length === 0 && p3.nicks === k);
    c.defaultmapsettings.mbAutoRespawn = true;
    live(p3); die(p3); k = p3.nicks!;
    later(200); p3.respawn();
    check('    ... a manual respawn first: one spawn, the fallback cancelled', p3.nicks === k + 1 && fb().length === 0);
    live(p3); die(p3); k = p3.nicks!;
    let stale = fb()[0];
    p3.connect(); open(p3);
    stale[1].fn();
    check('    ... a new socket (generation) before the fallback: cancelled, and a late run of the old timer spawns nothing', fb().length === 0 && p3.nicks === k);
    hello(p3); k = p3.nicks!;
    live(p3); die(p3);
    stale = fb()[0];
    e.app.mbRemovePlayer(3);
    stale[1].fn();
    check('    ... P3 removed before the fallback: cancelled, a late run spawns nothing', !!stale && fb().length === 0 && p3.nicks === k && !c.lmMbPlayers.isCurrent(p3));
    /* 26e against the 2 s limit and the send outcome: a new unit R whose spawn requests go through
     * the real handleSendNick / sendNick / sendMessage / sendBuffer. R.out counts the spawn packets
     * (opcode 0) its socket took (sendMessage true); the clock is the fake one (Date.now = clock),
     * so a request at t0 is followed by the limit at t0 + 2000 (refused) and t0 + 2001 (the first
     * ms allowed). */
    c.master.context = null;
    const r = Object.assign(e.app.mbAddPlayer()!, { out: 0 });
    r.updateCells = () => true;
    const rSend = r.sendMessage;
    r.sendMessage = function (this: SpectMock, v: DataView) { const spawn = v.byteLength > 1 && v.getUint8(0) === 0; const ok = rSend.call(this, v); if (spawn && ok === true) this.out = (this.out ?? 0) + 1; return ok; };
    open(r); hello(r);
    check('26e. unit R (real send path): its hello is one spawn packet on its socket (after 254 / 255)', r.out === 1 && r.socket.sent === 3, r.out + ' / ' + r.socket.sent);
    const tR = () => r._lmAutoRespTimer != null ? e.timers.get(r._lmAutoRespTimer) : undefined;
    const runR = () => { const id = r._lmAutoRespTimer, t = id != null ? e.timers.get(id) : undefined; if (!t || id == null) return false; e.timers.delete(id); t.fn(); return true; };
    /* its last own cell gone (opcode 16), the clock not moved */
    const kill = () => r.handleMessage(raw(16));
    /* a death soon after a spawn request: R respawned (manual) at t0, lives from t0 + 100, dies at t0 + 200 */
    const rapid = () => { later(3000); r.respawn(); const t0 = clock; later(100); live(r); later(100); kill(); return t0; };
    let o = r.out, t0 = rapid();
    check('26e/1. rapid death (t0 + 200, no game over): the fallback waits for the first ms the limit allows (1801 ms: t0 + 2001), not 1.5 s into it',
        r.out === o + 1 && !!tR() && tR()?.ms === 1801, tR()?.ms);
    later(1800);
    check('    ... at t0 + 2000 (2000 ms after the request) a spawn is refused: nothing sent or counted, the fallback kept',
        r._lmSpawnWait(clock) === 1 && r._lmSpawn('auto') === false && r.out === o + 1 && r._lmLastSpawnReq === t0 && r._lmDeadIdle === true && !!tR());
    later(1);
    check('    ... at t0 + 2001 the fallback runs: exactly one spawn packet, no timer left', runR() && r.out === o + 2 && r._lmLastSpawnReq === t0 + 2001 && r._lmAutoRespTimer === null &&
        r._lmDeadIdle === false, r.out - o);
    /* the limit moved while it waited (a request counted without ending it; no such path in spect.js) */
    o = r.out; rapid(); later(1801); r._lmLastSpawnReq = clock - 500;
    runR();
    const d1 = tR()?.ms!;
    r._lmLastSpawnReq = clock + d1 - 100;
    later(d1); runR();
    check('    ... the limit moved while it waited: once more to its first allowed ms (1501 ms), then it gives up (no loop, nothing sent)', d1 === 1501 && r._lmAutoRespTimer === null && r.out === o + 1, d1);
    o = r.out; t0 = rapid();
    let armed = r._lmAutoRespTimer!;
    later(100); r.handleMessage(p102(62));
    check('26e/2. the game over inside the limit (t0 + 300): nothing sent yet, the one recovery kept and moved to t0 + 2001 (1701 ms)',
        r.out === o + 1 && !!tR() && tR()?.ms === 1701 && !e.timers.has(armed) && r._lmLastSpawnReq === t0, tR()?.ms);
    later(1700);
    check('    ... at t0 + 2000: still nothing', r.out === o + 1 && r._lmSpawn('auto') === false && !!tR());
    later(1); runR();
    later(100); r.handleMessage(p102(62));
    check('    ... at t0 + 2001: exactly one spawn, no timer left; a second game over for that death: nothing', r.out === o + 2 && r._lmAutoRespTimer === null, r.out - o);
    o = r.out; later(3000); live(r); later(100); kill();
    armed = r._lmAutoRespTimer!;
    const ms3 = tR()?.ms;
    later(100); r.handleMessage(p102(62));
    check('26e/3. the game over outside the limit: one spawn at once, the 1.5 s fallback cancelled', ms3 === 1500 && r.out === o + 1 && r._lmAutoRespTimer === null && !e.timers.has(armed), ms3);
    later(1500); r.handleMessage(p102(62));
    check('    ... nothing more for that death (no fallback left, another game over)', r.out === o + 1);
    o = r.out; later(3000); live(r);
    const acct = () => [r._lmLastSpawnReq, r._lmAutoRespFor, r._lmAutoRespGen, r._lmDeadIdle, r.clientKey, r.socket.sent, r._lmAutoRespTimer, r._lmRespKind].join();
    let a0 = acct();
    r.handleMessage(p102(62));
    check('26e/4. the game over while R still lives (before the update that takes its last cell): no spawn, nothing counted, this life keeps its recovery',
        r.out === o && acct() === a0);
    later(100); kill(); later(1500); runR();
    check('    ... its death then: the fallback spawns it once', r.out === o + 1 && r._lmAutoRespTimer === null);
    o = r.out; later(3000); live(r); a0 = acct();
    check('26e/5. the spawn helper while R lives: refused for every kind, the send too (sendNick sends none), nothing sent or counted',
        (['manual', 'auto', 'login', 'hello'] as const).every((kd) => r._lmSpawn(kd) === false) && r.handleSendNick() === false && r.out === o && acct() === a0);
    later(100); kill(); a0 = acct();
    r.socket.readyState = 3;
    const closedRes = [r._lmSpawn('manual'), r.handleSendNick(), r.sendNick('x')].join();
    r.socket.readyState = 1;
    const key = r.clientKey ?? null;
    r.clientKey = null;
    const nokeyRes = [r._lmSpawn('manual'), r.handleSendNick()].join();
    r.clientKey = key;
    check('    ... dead, its socket not open, or before its client key: the send refuses, false all the way up, nothing counted, the cipher key not stepped',
        closedRes === 'false,false,false' && nokeyRes === 'false,false' && r.out === o && acct() === a0, closedRes + ' / ' + nokeyRes);
    later(1500); runR();
    check('    ... the death\'s fallback afterwards still spawns it once', r.out === o + 1 && r._lmAutoRespTimer === null);
    o = r.out; later(3000); live(r); later(100); kill();
    const st6 = tR()!;
    later(200); r.respawn();
    const t6 = clock;
    check('26e/6. a manual respawn before the fallback: one spawn, the fallback cancelled, the death marked recovered (its life, this socket)',
        r.out === o + 1 && r._lmAutoRespTimer === null && !!st6 && r._lmLastSpawnReq === t6 && r._lmRecovered() === true);
    /* the manual request queued on the socket satisfies the death's automatic recovery: a late game
     * over for that death is no new one (it rearmed a recovery that sent a second spawn at t0 + 2001,
     * handoff 2026-11-28 MB-01) */
    later(100); a0 = acct(); r.handleMessage(p102(62));
    check('    ... a late game over for that death (t0 + 100, its new life not shown yet): nothing armed, the dead wait, request time and recovery mark unchanged',
        r.out === o + 1 && r._lmAutoRespTimer === null && acct() === a0 && r._lmDeadIdle === false, acct());
    later(1901); st6.fn();
    check('    ... t0 + 2001, still no new life: exactly one spawn packet (and a late run of the cancelled fallback sends nothing)', r.out === o + 1 && r._lmAutoRespTimer === null, r.out - o);
    r.respawn();
    check('    ... the player asks again once the limit allows: that retry goes (one packet), nothing armed after it', r.out === o + 2 && r._lmLastSpawnReq === clock && r._lmAutoRespTimer === null, r.out - o);
    live(r); r.handleMessage(p102(62));
    check('    ... its new life, then a game over read while it lives: nothing', r.out === o + 2 && r._lmAutoRespTimer === null);
    o = r.out; later(3000); live(r); later(100); kill(); later(1500); runR();
    later(100); r.handleMessage(p102(62)); later(3000); r.handleMessage(p102(62));
    check('26e/7. the fallback spawned it; late game overs for that death (inside and outside the limit): no second spawn', r.out === o + 1 && r._lmAutoRespTimer === null, r.out - o);
    /* 8. a fallback put off to the end of the limit (rapid death), made obsolete before it runs */
    o = r.out; rapid();
    let st = tR()!;
    c.defaultmapsettings.mbAutoRespawn = false;
    later(st.ms); runR();
    c.defaultmapsettings.mbAutoRespawn = true;
    const off8 = r.out === o + 1;
    o = r.out; rapid(); st = tR()!;
    live(r); later(st.ms); runR();
    const life8 = r.out === o + 1;
    kill(); runR();
    o = r.out; rapid(); st = tR()!;
    r.connect(); open(r);
    later(st.ms); st.fn();
    const gen8 = r.out === o + 1 && r._lmAutoRespTimer === null;
    hello(r);
    o = r.out; rapid(); st = tR()!;
    const slot = r.slotId;
    e.app.mbRemovePlayer(slot);
    const r2 = e.app.mbAddPlayer();
    later(st.ms); st.fn();
    check('26e/8. a fallback put off to the end of the limit, then Background auto-respawn off / a new life / a new socket / the slot removed and given to a new unit: nothing sent',
        off8 && life8 && gen8 && r.out === o + 1 && !!r2 && r2 !== r && r2.slotId === slot && r2.socket.sent === 0, [off8, life8, gen8, r.out - o].join());
    /* 26e/9 - 26e/25: the spawn lifecycle of the handoff 2026-11-28 (multibox spawn lifecycle, its
     * section 10), each on a unit U of its own with the real send path: U.out counts the spawn packets
     * (opcode 0) its socket took; acctU: the request time, the recovery mark (life, socket), the dead
     * wait, the pending timer and its kind, the cipher key and the socket's packet count. An accepted
     * request (queued on the socket) satisfies the death's automatic recovery; a repeated or late game
     * over changes nothing; the player's respawn inside the 2 s limit is one pending request sent at the
     * first ms the limit allows; every kind passes the one eligibility test (_lmSpawnOk); a compressed
     * game over only for the life it came in. */
    c.defaultmapsettings.multiboxAmount = 6;
    c.defaultmapsettings.mbAutoRespawn = true;
    c.master.context = null; c.master.accessTokenFB = null; c.MultiPending = null;
    c.legendmod.play = true; c.multiboxPlayerEnabled = null;
    const mk = () => {
        const u = Object.assign(e.app.mbAddPlayer()!, { out: 0 });
        u.updateCells = () => true;
        const send = u.sendMessage;
        u.sendMessage = function (this: SpectMock, v: DataView) { const spawn = v.byteLength > 1 && v.getUint8(0) === 0; const ok = send.call(this, v); if (spawn && ok === true) this.out = (this.out ?? 0) + 1; return ok; };
        open(u); hello(u);
        return u;
    };
    const gone = (u: SpectMock) => e.app.mbRemovePlayer(u.slotId);
    const acctU = (u: SpectMock) => [u._lmLastSpawnReq, u._lmAutoRespFor, u._lmAutoRespGen, u._lmDeadIdle, u._lmAutoRespTimer, u._lmRespKind, u.clientKey, u.socket && u.socket.sent].join();
    const tU = (u: SpectMock) => u._lmAutoRespTimer != null ? e.timers.get(u._lmAutoRespTimer) : undefined;
    const runU = (u: SpectMock) => { const id = u._lmAutoRespTimer, t = id != null ? e.timers.get(id) : undefined; if (!t || id == null) return false; e.timers.delete(id); t.fn(); return true; };
    const killU = (u: SpectMock) => u.handleMessage(raw(16));
    /* the last request at t0 (returned), the life it brought from t0 + 100, its death at t0 + 200 */
    const rapidU = (u: SpectMock) => { later(3000); u.respawn(); const t0 = clock; later(100); live(u); later(100); killU(u); return t0; };
    /* a compressed 102 is inflated by a promise (DecompressionStream) */
    const settle: (_until?: () => boolean) => Promise<void> = idle;
    {
        /* MB-01, the handoff's reproduction (its section 2) */
        const u = mk();
        later(3000); live(u); later(100); killU(u); later(3000); live(u); later(100); killU(u);
        const o = u.out, life = u._lmLife;
        later(200);
        const ok = u._lmSpawn('manual'), t0 = clock;
        later(100);
        const a = acctU(u);
        u._lm102(62);
        const armed = u._lmAutoRespTimer;
        later(1901);
        const ran = runU(u);
        check('26e/9. MB-01 (handoff 2): life 2, a manual spawn at t0 (one opcode 0 on the socket), the late game over at t0 + 100, no new life by t0 + 2001: no automatic recovery armed or run, exactly one packet',
            life === 2 && ok === true && u.out === o + 1 && armed === null && !ran && acctU(u) === a && u._lmLastSpawnReq === t0 && u._lmDeadIdle === false && u._lmRecovered() === true,
            [life, ok, u.out - o, armed, ran].join());
        u.respawn();
        check('    ... the player asks again after the limit (still no life): the retry goes, one more packet at t0 + 2001, nothing armed after it',
            u.out === o + 2 && u._lmLastSpawnReq === t0 + 2001 && u._lmAutoRespTimer === null, u.out - o);
        later(100); const a2 = acctU(u); u.handleMessage(p102(62)); later(3000); u.handleMessage(p102(62));
        check('    ... late game overs for that death (inside and outside the limit): no automatic duplicate, nothing changed', u.out === o + 2 && acctU(u) === a2 && u._lmAutoRespTimer === null, acctU(u));
        gone(u);
    }
    {
        /* MB-02: an ignored game over leaves the dead wait as it is */
        const u = mk();
        later(3000); live(u); later(100); killU(u); later(100); u.handleMessage(p102(62));
        const o = u.out, a = acctU(u);
        const sent = o === 2 && u._lmDeadIdle === false && u._lmAutoRespTimer === null && u._lmRecovered() === true;
        later(300); u.handleMessage(p102(62));
        const inside = acctU(u) === a;
        later(3000); u.handleMessage(p102(62)); u.handleMessage(z102(62));
        await settle();
        check('26e/10. MB-02: an auto-respawn went out (game over), then repeated game overs before its first own cell (inside / outside the limit, plain and compressed): no packet, no timer, dead wait / request time / recovery mark unchanged',
            sent && inside && u.out === o && acctU(u) === a && u._lmDeadIdle === false && u._lmAutoRespTimer === null, [sent, inside, u.out - o, acctU(u)].join(' | '));
        c.defaultmapsettings.mbAutoRespawn = false;
        drop(u); open(u); hello(u);
        check('    ... then Background auto-respawn off and its socket drops: the reconnect\'s hello spawns it (its accepted request was not turned into a dead wait)', u.out === o + 1 && u._lmDeadIdle === false, u.out - o);
        c.defaultmapsettings.mbAutoRespawn = true;
        gone(u);
    }
    {
        /* a real death with Background auto-respawn off and no respawn asked for */
        const u = mk();
        c.defaultmapsettings.mbAutoRespawn = false;
        later(3000); live(u); later(100); killU(u);
        const noFb = u._lmAutoRespTimer === null && u._lmDeadIdle === true;
        later(100); u.handleMessage(p102(62));
        const o = u.out;
        check('26e/11. a real death with Background auto-respawn off, no respawn asked for: no fallback, its game over sends nothing, it waits dead', noFb && u._lmDeadIdle === true && u.out === 1 && u._lmAutoRespTimer === null, u.out);
        drop(u); open(u); hello(u);
        check('    ... its socket drops and reconnects: still dead (the hello sends nothing)', u.out === o && u._lmDeadIdle === true, u.out - o);
        c.defaultmapsettings.mbAutoRespawn = true;
        drop(u); open(u); hello(u);
        check('    ... the setting on again, the next reconnect: its hello brings it back (one packet)', u.out === o + 1 && u._lmDeadIdle === false, u.out - o);
        gone(u);
    }
    {
        /* MB-03: the respawn inside the 2 s limit */
        const u = mk();
        c.defaultmapsettings.mbAutoRespawn = false;
        let t0 = rapidU(u), o = u.out;
        u.respawn();
        const tm = tU(u), id = u._lmAutoRespTimer;
        check('26e/12. MB-03 (handoff 4): Background auto-respawn off, respawn at t0 + 200: no packet yet, one pending request for t0 + 2001 (1801 ms), its focus waiting',
            u.out === o && !!tm && tm.ms === 1801 && u._lmManualPend() && u._lmFocusOnSpawn === true && !!u._lmWantFocusAt && u._lmDeadIdle === false && u._lmLastSpawnReq === t0, tm && tm.ms);
        later(1800);
        check('    ... at t0 + 2000: still nothing (refused now, the request kept)', u.out === o && u._lmAutoRespTimer === id && u._lmSpawn('manual') === false && u._lmLastSpawnReq === t0);
        later(1); runU(u);
        check('    ... at t0 + 2001: exactly one opcode 0, no timer left', u.out === o + 1 && u._lmLastSpawnReq === t0 + 2001 && u._lmAutoRespTimer === null && !u._lmManualPend() && u._lmRecovered(), u.out - o);
        /* the strict limit */
        t0 = rapidU(u); o = u.out; later(1800);
        u.respawn();
        const t1 = tU(u);
        check('26e/13. respawn at t0 + 2000 (2000 ms after the request): no false success, one pending request 1 ms later', u.out === o && !!t1 && t1.ms === 1 && u._lmLastSpawnReq === t0, t1 && t1.ms);
        later(1); runU(u);
        check('    ... at t0 + 2001: one packet', u.out === o + 1 && u._lmLastSpawnReq === t0 + 2001 && u._lmAutoRespTimer === null);
        t0 = rapidU(u); o = u.out; later(1801); u.respawn();
        check('    ... respawn at t0 + 2001: sent at once, nothing armed', u.out === o + 1 && u._lmLastSpawnReq === t0 + 2001 && u._lmAutoRespTimer === null);
        t0 = rapidU(u); o = u.out; later(100); u.respawn(); later(1700); runU(u);
        const early = u.out === o && tU(u)?.ms === 1 && u._lmManualPend();
        later(1); runU(u);
        check('    ... a pending request whose timer fires 1 ms early (t0 + 2000): it waits that 1 ms (nothing sent), then one packet at t0 + 2001', early && u.out === o + 1 && u._lmLastSpawnReq === t0 + 2001 && u._lmAutoRespTimer === null);
        /* repeated presses */
        t0 = rapidU(u); o = u.out;
        const size = e.timers.size;
        u.respawn();
        const id2 = u._lmAutoRespTimer;
        later(300); u.respawn(); later(400); u.respawn(); u.respawn();
        check('26e/14. repeated presses while the respawn waits (t0 + 200, 500, 900): one pending request, the same timer, no packet, no extra timer',
            u.out === o && !!id2 && u._lmAutoRespTimer === id2 && e.timers.size === size + 1 && u._lmManualPend(), [u.out - o, e.timers.size - size].join());
        later(1101); runU(u);
        check('    ... at t0 + 2001: one packet, no timer left', u.out === o + 1 && u._lmAutoRespTimer === null && e.timers.size === size, u.out - o);
        later(500); u.respawn(); u.respawn();
        check('    ... presses inside the limit of that accepted request (no life yet): they are that request (no packet, nothing armed), the focus waits for its spawn',
            u.out === o + 1 && u._lmAutoRespTimer === null && u._lmFocusOnSpawn === true);
        c.defaultmapsettings.mbAutoRespawn = true;
        gone(u);
    }
    {
        /* the same death asked for by the fallback, a game over and the player */
        const u = mk();
        rapidU(u);
        const o = u.out, fb0 = u._lmAutoRespTimer;
        later(100); u.handleMessage(p102(62));
        const fb1 = u._lmAutoRespTimer;
        later(100); u.respawn();
        const mid = u._lmAutoRespTimer;
        later(100); u.handleMessage(p102(62));
        check('26e/15. one death: its fallback, a game over inside the limit, then the respawn (t0 + 400): one pending request, the player\'s; a game over after it keeps it (same timer, dead wait not set back)',
            !!fb0 && !!fb1 && fb1 !== fb0 && !e.timers.has(fb0) && !!mid && mid !== fb1 && !e.timers.has(fb1) && u._lmAutoRespTimer === mid && u._lmManualPend() && tU(u)?.ms === 1601 && u._lmDeadIdle === false && u.out === o,
            [fb0, fb1, mid, u._lmAutoRespTimer, tU(u)?.ms, u._lmDeadIdle].join());
        later(1501); runU(u); later(100); u.handleMessage(p102(62));
        check('    ... at t0 + 2001 one packet for all of them; a late game over then: nothing', u.out === o + 1 && u._lmAutoRespTimer === null, u.out - o);
        later(3000); live(u); later(100); killU(u); later(100); u.handleMessage(p102(62));
        const o2 = u.out;
        later(200); u.respawn();
        check('    ... next death: the game over auto-respawns it at once, a respawn inside that request\'s limit: no second packet or timer, the focus waits for that spawn',
            o2 === o + 2 && u.out === o2 && u._lmAutoRespTimer === null && u._lmFocusOnSpawn === true, o2 - o);
        later(1801); u.respawn();
        check('    ... asked again once the limit allows (no life came): honoured, one packet', u.out === o2 + 1, u.out - o2);
        /* the setting changed while the respawn waits */
        rapidU(u);
        const o3 = u.out;
        u.respawn();
        const id = u._lmAutoRespTimer;
        c.defaultmapsettings.mbAutoRespawn = false;
        later(100); u.handleMessage(p102(62));
        check('26e/16. a pending respawn, then Background auto-respawn off and a game over: the respawn stays (same timer), the dead wait not set',
            u._lmAutoRespTimer === id && u._lmManualPend() && u._lmDeadIdle === false && u.out === o3);
        later(1701); runU(u);
        check('    ... it goes at t0 + 2001 with the setting off: one packet', u.out === o3 + 1 && u._lmAutoRespTimer === null, u.out - o3);
        c.defaultmapsettings.mbAutoRespawn = true;
        gone(u);
    }
    {
        /* a pending respawn made obsolete before it runs */
        const u = mk();
        c.defaultmapsettings.mbAutoRespawn = false;
        rapidU(u);
        let o = u.out;
        u.respawn();
        let st = tU(u)!, sid = u._lmAutoRespTimer!;
        live(u); later(1801); e.timers.delete(sid); st.fn();
        const lifeOk = u.out === o && u._lmAutoRespTimer === null;
        killU(u);
        rapidU(u); o = u.out;
        u.respawn(); st = tU(u)!; sid = u._lmAutoRespTimer!;
        u.connect();
        const cancelled = !e.timers.has(sid) && u._lmAutoRespTimer === null;
        later(1801); st.fn();
        const sockOk = u.out === o;
        open(u); hello(u);
        /* MB-R12: the respawn asked for was for the socket it was asked on; the new socket's hello
         * finds it dead again with Background auto-respawn off (a reconnect spawned it by itself) */
        check('26e/17. a pending respawn, then its new life, or a new socket (connect) before it runs: the old timer sends nothing; the new socket\'s hello spawns nothing either (Background auto-respawn off: it waits dead)',
            lifeOk && cancelled && sockOk && u.out === o && u._lmDeadIdle === true, [lifeOk, cancelled, sockOk, u.out - o].join());
        rapidU(u); o = u.out;
        u.respawn(); st = tU(u)!; sid = u._lmAutoRespTimer!;
        const slot = u.slotId;
        gone(u);
        const nu = mk();
        later(1801); st.fn();
        check('    ... its slot removed and given to a new unit before it runs: cancelled, the old timer sends nothing on either unit',
            !e.timers.has(sid) && u.out === o && nu.slotId === slot && nu !== u && nu.out === 1, [u.out - o, nu.slotId, nu.out].join());
        c.defaultmapsettings.mbAutoRespawn = true;
        gone(nu);
    }
    {
        /* MB-04: a game over before the socket's hello, or while its login popup is open */
        const u = mk();
        later(3000); live(u); later(100); killU(u);
        u.connect(); open(u);
        const o = u.out, a = acctU(u);
        u._lm102(62); u.handleMessage(p102(62));
        check('26e/18. MB-04 (handoff 5): a new socket open with its keys (241) but no hello (242) yet, a dead unit, its game over: no automatic spawn, nothing changed',
            u._lmHello === false && u.clientKey === 7 && u.out === o && acctU(u) === a, acctU(u));
        hello(u);
        check('    ... its hello then spawns it once', u.out === o + 1, u.out - o);
        later(3000); live(u); later(100); killU(u);
        const fb = u._lmAutoRespTimer;
        u._lmPendLogin();
        const o2 = u.out, a2 = acctU(u);
        later(100); u._lm102(62); u.handleMessage(p102(62)); u.respawn();
        const quiet = u.out === o2 && u._lmAutoRespTimer === fb && (c.MultiPending as SpectMock | null) === u;
        later(1400); runU(u);
        check('    ... its login popup open for this socket: the game over, a respawn and the death\'s fallback send nothing (the popup stays bound)',
            quiet && u.out === o2 && (c.MultiPending as SpectMock | null) === u && u._lmPendBound() && u._lmAutoRespTimer === null, [quiet, u.out - o2, a2 === acctU(u)].join());
        c.MultiTokenReady(u, true); c.MultiPending = null;
        later(2000); u.handleMessage(p102(11));
        check('    ... the popup answered: the server\'s login answer spawns it once', u.out === o2 + 1, u.out - o2);
        later(3000); live(u); later(100); killU(u); u._lmPendLogin('facebook');
        const o3 = u.out;
        later(100); u.handleMessage(p102(62));
        const held = u.out === o3;
        check('    ... once more, the popup cancelled instead: its guest fallback spawns it once', held && c.lmMbLoginCancelled(c.lmMbLoginReq('facebook')) === true && u.out === o3 + 1 && (c.MultiPending as SpectMock | null) === null, u.out - o3);
        gone(u);
        /* a private server (no cipher): the border is its first spawn */
        c.legendmod.integrity = false;
        const pv = Object.assign(e.app.mbAddPlayer()!, { out: 0 });
        pv.updateCells = () => true;
        const pvSend = pv.sendMessage;
        pv.sendMessage = function (this: SpectMock, v: DataView) { const spawn = v.byteLength > 1 && v.getUint8(0) === 0; const ok = pvSend.call(this, v); if (spawn && ok === true) this.out = (this.out ?? 0) + 1; return ok; };
        pv.socket.readyState = 1; pv.socket.onopen!();
        let threw: unknown = null;
        try { pv.setMapOffset(-7071, -7071, 7071, 7071); } catch (err: unknown) { threw = err; }
        c.legendmod.integrity = true;
        check('    ... a private server (no cipher, no hello): its border (setMapOffset) still spawns it once', !threw && pv.integrity === false && pv.out === 1, threw ? (threw as { message?: unknown }).message : pv.out);
        gone(pv);
    }
    {
        /* MB-05: a compressed game over and the life it came in */
        const u = mk();
        later(3000); live(u); later(100); killU(u);
        const fb = u._lmAutoRespTimer, o = u.out;
        u.handleMessage(z102(62));
        later(100); live(u); later(100); killU(u);
        const fb2 = u._lmAutoRespTimer, a2 = acctU(u);
        await settle();
        check('26e/19. MB-05: a compressed game over read after a death, inflated after the next life began and died: not that death\'s (no packet, its fallback the same timer, nothing changed)',
            u.out === o && !!fb2 && fb2 !== fb && u._lmAutoRespTimer === fb2 && acctU(u) === a2, [u.out - o, acctU(u)].join());
        later(1500); runU(u);
        const o3 = u.out;
        later(3000); live(u);
        u.handleMessage(z102(62));
        later(100); killU(u);
        const fb3 = u._lmAutoRespTimer, a3 = acctU(u);
        await settle();
        check('    ... one read while the unit lived, inflated after its death: not acted on (as a plain one read while it lives), the death\'s fallback stays its recovery',
            o3 === o + 1 && u.out === o3 && !!fb3 && u._lmAutoRespTimer === fb3 && acctU(u) === a3, [o3 - o, u.out - o3].join());
        later(1500); runU(u);
        check('    ... that fallback spawns it once', u.out === o3 + 1, u.out - o3);
        later(3000); live(u); later(100); killU(u);
        const o4 = u.out;
        u.handleMessage(z102(62));
        await settle(() => u.out > o4);
        check('    ... a compressed game over of the current death (same life, read dead): one auto-respawn, the fallback cancelled', u.out === o4 + 1 && u._lmAutoRespTimer === null, u.out - o4);
        later(3000); live(u);
        u.handleMessage(z102(11));
        later(100); killU(u);
        const o5 = u.out;
        await settle(() => u.out > o5);
        check('    ... a compressed login answer (type 11) read while it lived, inflated after its death: decided by its type, it still spawns', u.out === o5 + 1, u.out - o5);
        gone(u);
    }
    {
        /* MB-03 focus: a later choice wins; a respawn that ends without a request lets the choice go */
        const u = mk(), w = mk();
        c.legendmod.play = true; c.multiboxPlayerEnabled = null;
        rapidU(u);
        const o = u.out;
        e.app._lmMbFocus(u);
        const waits = pendOf(c) === u && u._lmManualPend() && u._lmFocusOnSpawn === true && c.lmMbAutoFocusOk(w) === false;
        e.app._lmMbFocus(null);
        check('26e/20. a dead unit chosen while P1 plays, inside the limit: its respawn waits, the choice too; P1 chosen afterwards: the later choice wins (no pending choice, the unit\'s focus mark gone), the respawn stays',
            waits && pendOf(c) === null && u._lmFocusOnSpawn === false && !u._lmWantFocusAt && u._lmManualPend() && !c.multiboxPlayerEnabled && c.lmMbAutoFocusOk(w) === true, waits);
        later(1801); runU(u);
        check('    ... at t0 + 2001 it goes in the background (one packet) and takes no focus', u.out === o + 1 && !c.multiboxPlayerEnabled && pendOf(c) === null && u._lmFocusOnSpawn === false, u.out - o);
        rapidU(u);
        const o2 = u.out;
        e.app._lmMbFocus(u);
        const blocked = pendOf(c) === u && c.lmMbAutoFocusOk(w) === false;
        const sendF = u.socket.send;
        u.socket.send = () => { throw new Error('InvalidStateError'); };
        const k = u.clientKey, sent = u.socket.sent, req = u._lmLastSpawnReq;
        later(1801); runU(u);
        u.socket.send = sendF;
        check('26e/21. the chosen unit\'s pending respawn fails when it runs (the socket\'s send throws): no packet, the cipher key not stepped, the request time kept; its choice ends, a later focus is free (lmMbAutoFocusOk)',
            blocked && u.out === o2 && u.clientKey === k && u.socket.sent === sent && u._lmLastSpawnReq === req && u._lmAutoRespTimer === null &&
            pendOf(c) === null && u._lmFocusOnSpawn === false && !u._lmWantFocusAt && c.lmMbAutoFocusOk(w) === true, [blocked, u.out - o2, u.clientKey === k, pendOf(c)?.number].join());
        /* the unit in focus keeps its 25 s grace */
        rapidU(u);
        c.legendmod.play = false; c.multiboxPlayerEnabled = u.number;
        e.app._lmMbFocus(u);
        const pendIn = u._lmManualPend() && c.multiboxPlayerEnabled === u.number;
        u.socket.send = () => { throw new Error('InvalidStateError'); };
        later(1801); runU(u);
        u.socket.send = sendF;
        check('    ... the dead unit in focus, its respawn failing the same way: its focus mark ends, its 25 s grace (_lmWantFocusAt) stays, the focus stays on it',
            pendIn && u._lmFocusOnSpawn === false && !!u._lmWantFocusAt && clock - u._lmWantFocusAt < 25000 && c.multiboxPlayerEnabled === u.number);
        /* the failure at once (no limit to wait for) ends the choice too */
        later(3000);
        c.legendmod.play = true; c.multiboxPlayerEnabled = null;
        const o3 = u.out;
        u.socket.send = () => { throw new Error('InvalidStateError'); };
        e.app._lmMbFocus(u);
        u.socket.send = sendF;
        check('26e/22. the chosen unit\'s respawn refused at once (the send throws, the limit long over): no packet, no timer, no pending choice left',
            u.out === o3 && u._lmAutoRespTimer === null && pendOf(c) === null && u._lmFocusOnSpawn === false && c.lmMbAutoFocusOk(w) === true);
        gone(u); gone(w);
    }
    {
        /* audit 2026-11-28 MB-12: the chosen unit's respawn waits for the 2 s limit and its socket
         * cannot take it when it runs: a login popup opened for that socket meanwhile (its answer is
         * the spawn) or the socket closing (its onclose ends the choice). Nothing is sent and the
         * choice stays for them; a refused send ends it at once (26e/21, 26e/22). */
        const u = mk(), v = mk(), w = mk();
        c.legendmod.play = true; c.multiboxPlayerEnabled = null;
        rapidU(u);
        const o = u.out;
        e.app._lmMbFocus(u);
        u._lmPendLogin();
        later(1801); runU(u);
        const kept = u.out === o && u._lmAutoRespTimer === null && pendOf(c) === u && u._lmFocusOnSpawn === true && c.lmMbAutoFocusOk(w) === false;
        later(100); u.handleMessage(p102(11));
        check('26e/MB-12. the chosen unit\'s pending respawn meets a login popup opened for its socket: nothing sent, the choice kept; the login answer spawns it once, still chosen',
            kept && u.out === o + 1 && pendOf(c) === u, [kept, u.out - o].join());
        rapidU(v);
        const ov = v.out;
        e.app._lmMbFocus(v);
        v.socket.readyState = 2; /* closing: its onclose is on the way */
        later(1801); runU(v);
        const held = v.out === ov && v._lmAutoRespTimer === null && pendOf(c) === v && v._lmFocusOnSpawn === true;
        v.socket.readyState = 3; v.socket.closed = true; v.socket.onclose!();
        check('    ... another one\'s socket closing when it runs: nothing sent, the choice kept until the close, which ends it (a later focus free)',
            held && pendOf(c) === null && v._lmFocusOnSpawn === false && !v._lmWantFocusAt && c.lmMbAutoFocusOk(w) === true, [held, v.out - ov, pendOf(c) && (pendOf(c) as SpectMock).number].join());
        gone(u); gone(v); gone(w);
    }
    {
        /* ENF (owner decision 2026-12-01): the unit machine enforces. lmMbPlayers.unitTo refuses a step
         * not in unitTable (the written state stays; counted, illegalLast); window._lmMbLenient = true
         * applies it as before. The actions that would revive a removed or failed unit ask
         * lmMbPlayers.unitCan first and are not taken: a stray respawn / spawn / game over / late own
         * cell of a removed unit sends nothing and changes no flag; a failed unit's stray spawn or
         * own cell neither, its respawn connects (FAILED -> CONNECTING) and that socket's hello spawns it. */
        const R = c.lmMbPlayers, ST = R.ST;
        const flags = (x: SpectMock) => [x.active, x._lmLife, x._lmDeadIdle, x._lmIdleReq, x._lmWantFocusAt, x._lmFocusOnSpawn, x._lmFocusWait, !!x.socket,
            x.closedByUser, !!x._lmAutoRespTimer, x._lmSpawnGen, x._lmLastSpawnReq, x._lmUnitState].join();
        /* a late own cell of this unit's current socket (its record and opcode 32) */
        const lateCell = (x: SpectMock) => { const id = 900 + x.number; x._lmOwnIds = new Set([id]); return { id, spectator: x.number, _lmGen: x.connectionGeneration, removed: false, isFood: false }; };
        const stray = (x: SpectMock) => {
            const r: unknown[] = [];
            for (const f of [() => x.respawn(), () => x._lmSpawn('hello'), () => x._lmSpawn('login'), () => x._lmSpawn('auto'), () => x._lmSpawn('manual'),
                () => x._lm102(62), () => x._lm102(11), () => x._lmAdoptOwn(lateCell(x))]) {
                try { r.push(f()); } catch (err: unknown) { r.push('threw ' + (err as Error).message); }
            }
            return r.join();
        };
        const u = mk();
        later(3000); live(u); later(100); killU(u);
        const n0 = R.illegalSteps, s0 = u._lmUnitState!;
        const refused = R.unitTo(u, ST.ALIVE, 'stray') === false && u._lmUnitState === s0 && R.illegalSteps === n0 + 1 && R.illegalLast === 'unit ' + u.number + ': ' + R.stateNames[s0] + ' > ALIVE (stray)' && R.stateDrift() === 0;
        c._lmMbLenient = true;
        const applied = R.unitTo(u, ST.ALIVE, 'stray') === true && (u._lmUnitState as number) === ST.ALIVE && R.illegalSteps === n0 + 2;
        c._lmMbLenient = false;
        /* both on purpose: taken back (the written state as the flags give, the count as before) */
        LC.put(R, u); LC.forgive(R, n0);
        check('ENF-1. lmMbPlayers.unitTo enforces: a step not in unitTable is refused (written ' + R.stateNames[s0] + ' kept, counted, illegalLast); window._lmMbLenient = true applies it as before',
            refused && applied, [refused, applied, R.illegalLast].join(' / '));
        /* removed (mbRemovePlayer): every stray action of the old object is refused before any flag changes */
        gone(u);
        const fu = flags(u), ou = u.out, sock0 = e.sockets.length;
        const ru = stray(u);
        check('ENF-2. a removed unit: a stray respawn, spawn (hello, login answer, auto, manual), game over, login answer and late own cell revive nothing (no spawn packet, no socket, flags unchanged, REMOVED)',
            u.out === ou && e.sockets.length === sock0 && flags(u) === fu && u._lmUnitState === ST.REMOVED && !u.active && R.unitCan(u, 'connect', ST.CONNECTING) === false,
            [u.out - ou, e.sockets.length - sock0, ru, flags(u) === fu ? 'flags kept' : fu + ' -> ' + flags(u)].join(' / '));
        /* failed (its last retry given up): a stray spawn or own cell changes nothing; its respawn connects */
        const v = mk();
        later(3000); live(v); later(100); killU(v);
        v._reconnectAttempts = 8; v.socket.readyState = 3; v.socket.closed = true; v.socket.onclose!();
        const failed = v._lmUnitState === ST.FAILED && R.unitState(v) === ST.FAILED;
        const fv = flags(v), ov = v.out, sv0 = e.sockets.length;
        const rv = [v._lmSpawn('hello'), v._lmSpawn('auto'), v._lm102(62), v._lmAdoptOwn(lateCell(v))].join();
        const kept = v.out === ov && e.sockets.length === sv0 && flags(v) === fv && !v.active;
        v.respawn();
        const conn = !!v.socket && e.sockets.length === sv0 + 1 && v._lmUnitState === ST.CONNECTING;
        if (conn) { open(v); hello(v); }
        check('ENF-3. a failed unit: a stray spawn, game over or late own cell revives nothing; its respawn goes only through connect (FAILED -> CONNECTING) and that socket\'s hello spawns it',
            failed && kept && conn && v.out === ov + 1 && R.illegalSteps === n0 && R.stateDrift() === 0,
            [failed, kept, rv, conn, v.out - ov, R.illegalSteps - n0, R.illegalLast].join(' / '));
        gone(v);
    }
    {
        /* Multibox turned off, a server change: a pending respawn sends nothing afterwards */
        const u = mk();
        rapidU(u);
        const o = u.out;
        u.respawn();
        let st = tU(u)!, sid = u._lmAutoRespTimer!;
        e.LM._lmMbStop();
        later(1801); st.fn();
        const off = !e.timers.has(sid) && u.out === o && u._lmAutoRespTimer === null && u.closedByUser === true;
        const v = mk();
        rapidU(v);
        const ov = v.out;
        v.respawn(); st = tU(v)!; sid = v._lmAutoRespTimer!;
        e.LM.flushSpecsData();
        later(1801); st.fn();
        check('26e/23. a pending respawn, then Multibox turned off (LM._lmMbStop) / a server change (flushSpecsData): cancelled, the old timer sends nothing',
            off && !e.timers.has(sid) && v.out === ov && v._lmAutoRespTimer === null && v.closedByUser === true, [off, v.out - ov].join());
    }
    {
        /* 26f. MB-01..05 / MB-19 / MB-22: the holder's login with the other account (real spect.js,
         * real send path). The master takes the popup's owner when it opens (lmMbLoginReq) and hands
         * it back with the answer (lmMbLoginDone) or the cancel (lmMbLoginCancelled): a popup of an
         * earlier request or of another unit changes nothing for the one that waits now. */
        const logs: string[] = [], log0 = c.console.log;
        c.console.log = (m: unknown) => { logs.push(String(m)); };
        Object.assign(c.master, { context: 'google', accessTokenFB: null, accessTokenFBAt: 0 });
        c.popups = 0;
        const tok = (u: SpectMock) => { u.tokens = []; const s = u.sendFbToken; u.sendFbToken = function (this: SpectMock, t: string) { this.tokens!.push(t); return s.call(this, t); }; return u; };
        const h = mk(); tok(h);
        const reqA = c.lmMbLoginReq('facebook')!;
        check('26f. MB-22: the holder (main on Google) waits for the Facebook popup, logged as "Main: Google, Multi: Facebook"; no spawn yet',
            (c.MultiPending as SpectMock | null) === h && c.popups === 1 && h.out === 0 && !!reqA && reqA.unit === h && logs.includes('[SPECT] Login Tokens - Main: Google, Multi: Facebook'), [c.popups, h.out].join());
        const url = h.ws;
        /* FX-F5: the reconnect's hello takes over request A (popup A stays the one on screen); a
         * second popup made the answer of A go nowhere */
        h.connect(); open(h); hello(h);
        const reqB = c.lmMbLoginReq('facebook')!;
        check('    ... it reconnects (same server URL) with popup A open: no second popup, request A moves to the new socket, one 60 s wait', h.ws === url && (c.MultiPending as SpectMock | null) === h && c.popups === 1 && reqB.id === reqA.id && waits().length === 1);
        hello(h);
        check('    ... MB-05: a repeated hello while A is open: no second popup, no guest spawn', c.popups === 1 && h.out === 0);
        c.master.accessTokenFB = 'tokA'; c.master.accessTokenFBAt = clock;
        check('    ... a Google answer for A (the other provider): nothing sent, A still waits', c.lmMbLoginDone(c.lmMbLoginReq('google')) === false && h.tokens!.length === 0 && (c.MultiPending as SpectMock | null) === h);
        check('    ... popup A answers: its token on the new socket, the wait over, no spawn before the login answer',
            c.lmMbLoginDone(reqA) === true && h.tokens!.join() === 'tokA' && h.accessTokenSent === true && (c.MultiPending as SpectMock | null) === null && waits().length === 0 && h.out === 0);
        c.application.cacheCustomSkin = () => { };
        h.handleMessage(raw(103)); hello(h);
        check('    ... MB-19: a 103 and a repeated hello after the login: no token again, no popup, no spawn', h.tokens!.length === 1 && c.popups === 1 && h.out === 0 && (c.MultiPending as SpectMock | null) === null);
        later(3000); h.handleMessage(p102(11));
        check('    ... the login answer (102 type 11) spawns it once', h.out === 1);
        later(3000);
        h.connect(); open(h); hello(h);
        check('    ... MB-05: a reconnect to the same URL with the token cached: the token, no popup, no spawn yet (it spawned at once, as a guest before the login)',
            h.ws === url && h.tokens!.join() === 'tokA,tokA' && c.popups === 1 && h.out === 1, [h.tokens!.join(), h.out].join(' / '));
        h.handleMessage(p102(11));
        check('    ... its login answer spawns it once', h.out === 2);
        /* another unit waits in the slot now */
        c.master.accessTokenFB = null;
        h.connect(); open(h); hello(h);
        const reqC = c.lmMbLoginReq('facebook')!;
        c.master.accessTokenFB = 'late'; c.master.accessTokenFBAt = clock;
        check('    ... MB-01 / MB-02: popup A (an earlier request of this unit) cancelled or answered late while C waits: nothing sent, C still waits, its wait kept',
            reqC.id !== reqA.id && c.lmMbLoginCancelled(reqA) === false && c.lmMbLoginDone(reqA) === false && (c.MultiPending as SpectMock | null) === h && h.tokens!.length === 2 && h.out === 2 && waits().length === 1);
        c.master.accessTokenFB = null;
        gone(h);
        const h2 = tok(mk()), reqD = c.lmMbLoginReq('facebook')!;
        c.master.accessTokenFB = 'tokC'; c.master.accessTokenFBAt = clock;
        check('    ... MB-01: the holder removed with popup C open, a new unit waits (D): C\'s cancel and answer do nothing for it',
            reqC.unit === h && reqD.unit === h2 && h2.slotId === h.slotId && c.lmMbLoginCancelled(reqC) === false && c.lmMbLoginDone(reqC) === false &&
            (c.MultiPending as SpectMock | null) === h2 && h2.tokens!.length === 0 && h2.out === 0 && h.tokens!.length === 2);
        check('    ... D cancelled: the new unit plays as guest at once (one spawn)', c.lmMbLoginCancelled(reqD) === true && (c.MultiPending as SpectMock | null) === null && h2.out === 1);
        /* MB-04: only the socket's first spawn skips the 2 s limit */
        const g3 = mk();
        later(100);
        check('    ... MB-04: a guest\'s hello is its first spawn; a second hello spawn (guest fallback) within 2 s: refused', g3.out === 1 && g3._lmSpawn('hello') === false && g3.out === 1);
        later(3000); hello(g3);
        check('    ... a repeated hello (242) on that socket later: no spawn', g3.out === 1);
        g3.respawn();
        const t0 = clock;
        g3.connect(); open(g3); hello(g3);
        check('    ... a new socket right after a spawn: its hello still goes at once (its first spawn)', g3.out === 3 && clock === t0, g3.out);
        gone(g3); gone(h2);
        c.console.log = log0;
        Object.assign(c.master, { context: null, accessTokenFB: null });
    }
    /* 25d. the Google sign-in on our domains (ogario.v4.master.js _lmSetupGis): an answer to a multibox
     * unit's popup that comes after its wait ended (60 s, cancelled, removed) stays for multibox */
    const msrc = _lmReadSource(_lmResolvePath('ogario/' + ('ogario.v4.master.js'))).replace(/\r\n/g, '\n');
    const gisSrc = (() => { const i = msrc.indexOf('    function _lmSetupGis() {'); if (i < 0) return null; let d = 0;
        for (let k = msrc.indexOf('{', i); k < msrc.length; k++) { if (msrc[k] === '{') d++; else if (msrc[k] === '}' && !--d) return msrc.slice(i, k + 1); } return null; })();
    if (!gisSrc) { check('26d. ogario.v4.master.js _lmSetupGis found', false); return; }
    const g: { clicks: Array<() => void>; logins: unknown[]; ready: unknown[][]; scripts: Array<{ onload?: () => void }>; cb?: (res: { credential: string }) => void } = { clicks: [], logins: [], ready: [], scripts: [] };
    const btn = { parentNode: { insertBefore() { } }, nextSibling: null, addEventListener(t: string, fn: () => void) { if (t === 'click') g.clicks.push(fn); } };
    const doc = { getElementById: (id: string) => (id === 'gplusLogin' ? btn : null), createElement: () => { const s: { onload?: () => void } = {}; g.scripts.push(s); return s; }, head: { appendChild() { } } };
    /* spect.js's request API as the master sees it: a ticket of the unit waiting at the click; the
     * answer is taken only while that unit still waits (g.ready: [unit, provider]) */
    const gwin: { MultiPending: unknown; lmMbLoginReq: (p: unknown) => { unit: unknown; provider: unknown } | null; lmMbLoginDone: (r: { unit: unknown; provider: unknown } | null) => boolean } = { MultiPending: null, lmMbLoginReq: (p: unknown) => (gwin.MultiPending ? { unit: gwin.MultiPending, provider: p } : null),
        lmMbLoginDone: (r: { unit: unknown; provider: unknown } | null) => { if (!r || gwin.MultiPending !== r.unit) return false; gwin.MultiPending = null; g.ready.push([r.unit, r.provider]); return true; } };
    /* the identity's owner (agar-identity.js lmIdentitySet, STATE-9a) on that window: the login sets loggedIn through it */
    new Function('window', sourcePaths.readIdentityOwner())(gwin);
    const gself = { google: { accounts: { id: { initialize(o: { callback: (res: { credential: string }) => void }) { g.cb = o.callback; }, prompt() { }, renderButton() { } } } }, updateStorage() { } };
    const gopt = { loginIntent: '0', context: 'facebook', userInfo: {} };
    const gmaster: { accessTokenGPlus?: string; doLoginWithGPlus(t: string): void } = { doLoginWithGPlus(t: string) { g.logins.push(t); } };
    const gq = () => ({ attr() { return this; }, css() { return this; } });
    const setup = new Function('self', 'window', 'document', 'options', 'master', '$', 'toastr', '_lmMT', '_lmMTag', '_lmG1e', '_lmDecodeJwtPayload', '_lmApplyGoogleProfile', 'MultiTokenReady', '_LM_GIS_CLIENT_ID', 'console',
        gisSrc + '\nreturn _lmSetupGis;')(gself, gwin, doc, gopt, gmaster, gq, { info() { }, warning() { } }, (_k: unknown, d: unknown) => d, () => '', (v: unknown) => String(v == null ? '' : v), () => ({}), () => { }, (u: unknown, fromLogin: unknown) => g.ready.push([u, fromLogin]), 'id', { log() { }, warn() { }, error() { } }) as () => void;
    setup();
    g.scripts[0].onload!();
    const unit = { name: 'P2' };
    gwin.MultiPending = unit; g.clicks.forEach((fn) => fn());
    g.cb!({ credential: 'alt-1' });
    check('26d. Google popup of a waiting unit answered: the unit takes it (lmMbLoginDone), the main player is not logged in', g.ready.length === 1 && g.ready[0][0] === unit && g.ready[0][1] === 'google' &&
        g.logins.length === 0 && gmaster.accessTokenGPlus === 'alt-1');
    gwin.MultiPending = unit; g.clicks.forEach((fn) => fn());
    gwin.MultiPending = null; /* its wait ended (60 s, cancelled, removed) before the answer */
    g.cb!({ credential: 'alt-2' });
    check('    ... the answer comes after the unit\'s wait ended: kept for multibox only, the main player not logged into that account, its provider kept',
        g.ready.length === 1 && g.logins.length === 0 && gmaster.accessTokenGPlus === 'alt-2' && gopt.context === 'facebook' && gopt.loginIntent === '0', [g.logins.join(), gopt.context].join(' / '));
    g.clicks.forEach((fn) => fn());
    g.cb!({ credential: 'main-1' });
    check('    ... the player\'s own Google click afterwards logs the main player in as before', g.logins.join() === 'main-1' && gopt.context === 'google');
    g.clicks.forEach((fn) => fn()); gwin.MultiPending = unit; /* a unit starts waiting before the answer */
    g.cb!({ credential: 'main-2' });
    check('    ... MB-03: the main player\'s click answered while a unit waits: the main player logs in, the unit gets nothing', g.logins.join() === 'main-1,main-2' && g.ready.length === 1);
    gwin.MultiPending = null;
    /* 26g. MB-01..03, the Facebook popup (ogario.v4.master.js clear / init): the unit and request it
     * is for are taken when it opens; its answer and its cancel go to them only, and a popup opened
     * for the main player stays the main player's when a unit starts waiting before it answers */
    const fnOf = (head: string): string | null => { const i = msrc.indexOf(head); if (i < 0) return null; let d = 0;
        for (let k = msrc.indexOf('{', i); k < msrc.length; k++) { if (msrc[k] === '{') d++; else if (msrc[k] === '}' && !--d) return msrc.slice(i, k + 1); } return null; };
    const fbSrc = [fnOf('    function clear(forUnit) {') || fnOf('    function clear(_nbToClear) {'), fnOf('    function init(response, forMulti, req) {')];
    if (!fbSrc[0] || !fbSrc[1]) { check('26g. ogario.v4.master.js clear / init (Facebook) found', false); return; }
    const fq: { cbs: Array<(r: unknown) => void>; logins: unknown[]; done: Array<{ unit: unknown; provider: string }>; cancels: Array<{ unit: unknown }> } = { cbs: [], logins: [], done: [], cancels: [] };
    const fwin: { MultiPending: unknown; lmMbLoginReq: (p: string) => { unit: unknown; provider: string } | null; lmMbLoginDone: (r: { unit: unknown; provider: string } | null) => boolean; lmMbLoginCancelled: (r: { unit: unknown } | null) => boolean } = { MultiPending: null, lmMbLoginReq: (p: string) => (fwin.MultiPending ? { unit: fwin.MultiPending, provider: p } : null),
        lmMbLoginDone: (r: { unit: unknown; provider: string } | null) => { if (r) fq.done.push(r); return !!r && fwin.MultiPending === r.unit; }, lmMbLoginCancelled: (r: { unit: unknown } | null) => { if (r) fq.cancels.push(r); return false; } };
    new Function('window', sourcePaths.readIdentityOwner())(fwin); /* lmIdentitySet (agar-identity.js, STATE-9a) */
    const fself = { FB: { login(cb: (r: unknown) => void) { fq.cbs.push(cb); }, api() { } }, updateStorage() { } };
    const fopt = { loginIntent: '0', context: 'google', userInfo: {} };
    const fmaster: { accessTokenFB?: string; doLoginWithFB(t: string): void } = { doLoginWithFB(t: string) { fq.logins.push(t); } };
    const fbClick = new Function('self', 'window', 'options', 'master', '$', 'toastr', '_lmMT', '_lmMTag', '_lmG1e', 'doFB', 'console', 'alert',
        'var f = 0, fbClickSeq = 0;\n' + fbSrc.join('\n') + '\nreturn clear;')(fself, fwin, fopt, fmaster, gq, { info() { }, warning() { } }, (_k: unknown, d: unknown) => d, () => '', (v: unknown) => String(v == null ? '' : v), () => { }, { log() { }, warn() { }, error() { } }, () => { }) as (forUnit?: string) => void;
    const ans = (t: string) => ({ status: 'connected', authResponse: { accessToken: t } });
    const U1 = { name: 'U1' }, U2 = { name: 'U2' };
    fbClick(); /* the main player's own Facebook click */
    fwin.MultiPending = U1; /* a unit starts waiting before it answers */
    fq.cbs[0](ans('main-fb'));
    check('26g. MB-03: a popup opened for the main player answers while a unit waits: the main player logs in, the unit gets nothing',
        fq.logins.join() === 'main-fb' && fq.done.length === 0 && fmaster.accessTokenFB === undefined && fwin.MultiPending === U1);
    fbClick('multibox'); /* opened for U1 (its own flow, spect.js getTheOppositeSocialToken) */
    fwin.MultiPending = U2; /* U1's wait ended, U2 waits now */
    fq.cbs[1](ans('alt-fb'));
    check('    ... MB-01: a popup opened for U1 answers while U2 waits: handed back with U1\'s request (not given to U2), kept for multibox, the main player not logged in',
        fq.done.length === 1 && fq.done[0].unit === U1 && fq.done[0].provider === 'facebook' && fq.logins.join() === 'main-fb' && fmaster.accessTokenFB === 'alt-fb' && fopt.context === 'facebook');
    fwin.MultiPending = U1; fbClick('multibox');
    fwin.MultiPending = U2;
    fq.cbs[2](null); fq.cbs[2]({ status: 'unknown' });
    check('    ... MB-02: U1\'s popup cancelled while U2 waits: both cancels carry U1\'s request', fq.cancels.length === 2 && fq.cancels.every((r) => r.unit === U1));
    fwin.MultiPending = U1;
    fbClick(); /* AUTH-FB-LOGIN: the main Facebook button while U1 waits */
    fq.cbs[3](ans('main-fb2'));
    check('    ... the main Facebook button while a unit waits: the main player\'s popup and login, the unit\'s wait let go, it gets nothing',
        fq.logins.join() === 'main-fb,main-fb2' && fq.done.length === 1 && fq.cancels.length === 3 && fq.cancels[2].unit === U1, JSON.stringify({ logins: fq.logins, done: fq.done.length, cancels: fq.cancels.length }));
    fwin.MultiPending = null;
}

/* 26h. a unit's connection lifecycle (real spect.js): no unit in an Expanding Land private room (its
 * URL is the main connection's single-use ticket) or a replay, also not by a reconnect; a unit that
 * gave up reconnecting with its login popup open frees the login for the main player; a reconnect
 * while that popup is open opens no second one and the popup's answer logs in the new socket; a
 * cached token the server refused (102 type 20 before its login answer) is dropped, the next hello
 * plays as guest and the token is not resent on every reconnect. */
function sec26h() {
    const roomFn = block('function _lmIsRoomUrl(u) {');
    const mk = (o?: { token?: string }) => {
        const e = realEnv(), c = e.ctx;
        Object.assign(c, { ogarcopythelb: {}, core: null, played: 0, play: () => { c.played++; } });
        vm.runInContext('Object.assign(application, {' + mbMethods.map((m) => m[1]).join(',\n') + '}); application.hideMenu = function () {};', c);
        if (roomFn) vm.runInContext(roomFn + '\nwindow._lmIsRoomUrl = _lmIsRoomUrl;', c);
        c.defaultmapsettings.multiboxAmount = 3;
        c.legendmod.play = true; c.legendmod.clientVersionString = '3.708'; c.FB = { login() { } }; c.facebookRelogin = () => true;
        Object.assign(c.master, { context: 'google', accessTokenFB: (o && o.token) || null, accessTokenFBAt: o && o.token ? Date.now() : 0, facebookLogin() { c.popups = (c.popups || 0) + 1; } });
        return e;
    };
    const spy = (u: SpectMock) => { u.tokens = []; u.nicks = 0; u.sendFbToken = (tk: string) => { u.tokens.push(tk); u.accessTokenSent = true; }; u.handleSendNick = () => { u.nicks++; return true; }; };
    const open = (u: SpectMock) => { u.socket.readyState = 1; u.socket.onopen!(); u.protocolKey = 5; u.clientKey = 7; };
    const hello = (u: SpectMock) => { u.handleMessage(new DataView(Uint8Array.of(242, 0, 0, 0, 0).buffer)); };
    const drop = (e: ReturnType<typeof mk>, u: SpectMock) => { if (u.socket) { u.socket.readyState = 3; u.socket.closed = true; u.socket.onclose!(); } const rt = u.reconnectTimer ? e.timers.get(u.reconnectTimer) : undefined; if (rt) { e.timers.delete(u.reconnectTimer!); rt.fn(); } };
    const ROOM = 'wss://api.legendmod.ml/el-room/ABCDEF?t=single-use-ticket';
    {
        const e = mk(), c = e.ctx;
        check('26h. fixture: _lmIsRoomUrl found (private-rooms.js)', !!roomFn);
        c.legendmod.ws = ROOM; c.legendmod.integrity = false;
        const u = e.app.mbEnable(), u2 = e.app.mbAddPlayer();
        check('26h. Expanding Land private room: multibox opens no unit and no socket on the single-use ticket, a toast says why',
            !u && !u2 && e.sockets.length === 0 && c.lmMbPlayers.count() === 1 && (c.warnings || []).some((t) => t.indexOf('game2.spMbNoRoom') >= 0), e.sockets.map((s) => s.url).join() + ' ' + (c.warnings || []).join());
        c.legendmod.ws = 'wss://replay-x.agar.io'; c.legendmod.integrity = true;
        check('    ... a replay (LM._lmSpecLocal): no unit either', !e.app.mbEnable() && e.sockets.length === 0);
        c.legendmod.ws = 'wss://test';
        const p2 = e.app.mbEnable()!;
        c.legendmod.ws = ROOM;
        for (let i = 0; i < 9; i++) drop(e, p2);
        check('    ... a unit opened before: its reconnects never open the room ticket', !!p2 && !e.sockets.some((s) => s.url === ROOM), e.sockets.map((s) => s.url).join());
    }
    {
        const e = mk(), c = e.ctx;
        const p2 = e.app.mbEnable()!;
        p2.handleSendNick = () => true;
        open(p2); hello(p2);
        const waited = c.MultiPending === p2 && c.popups === 1;
        for (let i = 0; i < 9; i++) drop(e, p2);
        check('26h. a unit that gave up reconnecting with its login popup open: the login is free again (the main player\'s next login is not a multibox one)',
            waited && c.lmMbStatus(p2) === 'offline' && c.MultiPending === null, c.lmMbStatus(p2) + ' ' + (c.MultiPending === p2));
    }
    {
        const e = mk(), c = e.ctx;
        const p2 = e.app.mbEnable()!;
        spy(p2);
        open(p2); hello(p2);
        const req1 = c.lmMbLoginReq('facebook');
        drop(e, p2); open(p2); hello(p2);
        check('26h. the socket drops and reconnects while the unit\'s login popup is open: no second popup', c.popups === 1 && c.MultiPending === p2, c.popups);
        c.master.accessTokenFB = 'fb'; c.master.accessTokenFBAt = Date.now();
        check('    ... the answer of the popup on screen logs the unit in on its new socket', c.lmMbLoginDone(req1) === true && p2.tokens.join() === 'fb', p2.tokens.join());
    }
    {
        const e = mk({ token: 'revoked-fb' }), c = e.ctx;
        const p2 = e.app.mbEnable()!;
        spy(p2);
        open(p2); hello(p2);
        const sent1 = p2.tokens.join();
        /* AUTH-REALM11: the main player's session (P1) beside it: a unit's refusal is the unit's alone */
        const p1Calls: string[] = [];
        Object.assign(c.master, { accessToken: 'p1-google', onDisconnect() { p1Calls.push('onDisconnect'); }, logout() { p1Calls.push('master.logout'); }, refreshSocialToken() { p1Calls.push('refresh'); } });
        c.logout = () => { p1Calls.push('logout'); };
        p2._lm102(20);
        check('26h. the cached token refused (102 type 20 before its login answer): dropped from the cache', sent1 === 'revoked-fb' && c.master.accessTokenFB === null, sent1 + ' ' + c.master.accessTokenFB);
        drop(e, p2); open(p2); hello(p2);
        check('    ... AUTH-REALM11: the unit\'s refusal and drop leave P1 logged in: no logout, no token refresh, no master.onDisconnect, P1\'s token and provider kept',
            !p1Calls.length && c.master.accessToken === 'p1-google' && c.master.context === 'google', p1Calls.join() + ' ' + c.master.accessToken + ' ' + c.master.context);
        check('    ... the next hello plays as guest: one spawn, no token, no popup', p2.nicks === 1 && p2.tokens.length === 1 && !c.popups, [p2.nicks, p2.tokens.length, c.popups].join());
        for (let i = 0; i < 7; i++) { p2._lm102(20); drop(e, p2); open(p2); hello(p2); }
        check('    ... later reconnects never resend the refused token', p2.tokens.join() === 'revoked-fb', p2.tokens.join());
        const e2 = mk({ token: 'good-fb' }), c2 = e2.ctx, q2 = e2.app.mbEnable()!;
        spy(q2); open(q2); hello(q2);
        q2._lm102(11); q2._lm102(20);
        check('    ... a 102 type 20 after the login answer (11): the token stays cached', c2.master.accessTokenFB === 'good-fb');
    }
}

/* 27. LC: the observe-only player lifecycle (mb-players.js lmMbPlayers.unitState / checkInvariants)
 * with the real spect.js and multibox start: a unit's socket from its opening to its login popup, a
 * drop while that popup is open and the reconnect that takes it over, the give-up after 8 drops
 * (offline, the login free again), a second unit that plays as guest, Full Map on beside them, a
 * removal and Full Map off. The derived states follow the code and no invariant is broken after any
 * step. Nothing here changes what the code does. */
function sec27() {
    const e = realEnv(), c = e.ctx, R = c.lmMbPlayers;
    if (!R || typeof R.checkInvariants !== 'function') { check('27. LC: lmMbPlayers.checkInvariants found', false); return; }
    Object.assign(c, { ogarcopythelb: {}, core: null, play: () => { } });
    vm.runInContext('Object.assign(application, {' + mbMethods.map((m) => m[1]).join(',\n') + '}); application.hideMenu = function () {};', c);
    c.defaultmapsettings.multiboxAmount = 3;
    c.legendmod.play = true; c.legendmod.clientVersionString = '3.708'; c.FB = { login() { } }; c.facebookRelogin = () => true;
    Object.assign(c.master, { context: 'google', accessTokenFB: null, accessTokenFBAt: 0, facebookLogin() { c.popups = (c.popups || 0) + 1; } });
    const open = (u: SpectMock) => { u.socket.readyState = 1; u.socket.onopen!(); u.protocolKey = 5; u.clientKey = 7; };
    const hello = (u: SpectMock) => { u.handleMessage(new DataView(Uint8Array.of(242, 0, 0, 0, 0).buffer)); };
    const close = (u: SpectMock) => { if (u.socket) { u.socket.readyState = 3; u.socket.closed = true; u.socket.onclose!(); } };
    const retry = (u: SpectMock) => { const rt = u.reconnectTimer ? e.timers.get(u.reconnectTimer) : undefined; if (rt) { e.timers.delete(u.reconnectTimer!); rt.fn(); } };
    const seen: string[] = [], broken: string[] = [], drift: string[] = [], ill0 = R.illegalSteps || 0;
    /* SM: the state the real code wrote (lmMbPlayers.unitTo) equals the one the flags give, for this unit and every unit in spects */
    const at = (why: string, u: SpectMock, fn: () => void) => {
        fn(); const n = R.checkInvariants(); seen.push(why + ' ' + R.stateName(u)); if (n) broken.push(why + ': ' + R.invNames[R.invFirst]);
        if (R.stateDrift && (u._lmUnitState !== R.unitState(u) || R.stateDrift())) drift.push(why + ': written ' + R.stateNames[u._lmUnitState!] + ', flags ' + R.stateName(u));
    };
    const p2 = e.app.mbEnable();
    if (!p2) { check('27. LC: multibox start opened a unit', false); return; }
    p2.handleSendNick = () => true;
    at('open', p2, () => { });
    at('socket open', p2, () => open(p2));
    at('hello', p2, () => hello(p2));
    at('drop', p2, () => close(p2));
    at('retry', p2, () => retry(p2));
    at('socket open', p2, () => open(p2));
    at('hello', p2, () => hello(p2));
    for (let i = 0; i < 9; i++) at('drop ' + (i + 1), p2, () => { close(p2); retry(p2); });
    const p3 = e.app.mbAddPlayer();
    if (p3) {
        p3.handleSendNick = () => true;
        at('P3 open', p3, () => { });
        at('P3 socket open', p3, () => open(p3));
        at('P3 hello', p3, () => hello(p3));
        at('Full Map on', p3, () => { e.app.setShowFullSpectator(); e.fullOf().forEach(e.handshake); });
        at('P3 removed', p3, () => e.app.mbRemovePlayer(p3.slotId));
        at('Full Map off', p3, () => e.app.setShowFullSpectator());
    }
    const want = ['open CONNECTING', 'socket open HANDSHAKE', 'hello LOGIN_WAIT', 'drop RECONNECTING', 'retry CONNECTING', 'socket open HANDSHAKE', 'hello LOGIN_WAIT'];
    check('27. LC a unit\'s socket and login with the real spect.js: the derived states (' + seen.slice(0, 7).join(', ') + ')',
        want.every((w, i) => seen[i] === w), seen.slice(0, 7).join(', '));
    check('    ... after 8 drops it gave up: FAILED (' + seen[15] + '), the login free; P3 plays as guest (' + seen[18] + '), the removed P3 (' + seen[20] + ')',
        seen[15] === 'drop 9 FAILED' && c.MultiPending === null && /SPAWN_REQUESTED$/.test(seen[18] || '') && /REMOVED$/.test(seen[20] || ''), seen.slice(15).join(', '));
    check('    ... no lifecycle invariant broken after any of the ' + seen.length + ' steps (Full Map tiles beside the units included)', !broken.length, broken.join('; '));
    check('    ... SM: the written state equals the derived one after every step, no illegal step counted (lmMbPlayers.unitTo)',
        typeof R.unitTo === 'function' && !drift.length && (R.illegalSteps || 0) === ill0, drift.join('; ') + ' illegal ' + ((R.illegalSteps || 0) - ill0));
}

/* 36. AUTH-1 (owner plan "authoritative lifecycle", step 1: observe only): the lifecycle matrix with
 * the real spect.js, mb-players.js and multibox start, scene by scene: reconnect (drop, error, backoff,
 * give-up, a failed unit's retry), spawn (hello, login popup answered / cancelled, a refused token and
 * the guest after it), death, manual respawn inside and after the 2 s limit, Background auto-respawn
 * off / on (game over, its fallback), ClearAll 18 / ClearOwned 20, a server change, a mode change and
 * a private server, Practice and a replay (a unit's reconnect refused there), multibox off, Full Map
 * on / off / 114 / 85 / stall / renew / give-up / retry beside a living unit, Add Player to the
 * maximum, a lower and a higher maximum, removals, captcha 85 / 87 of a unit. After every step
 * (lib/lifecycle-cover.js): the written unit state equals the derived one, no illegal unit or tile
 * step, no invariant broken. The rows of lmMbPlayers.unitTable / Spect._lmTileTable used are printed
 * (info line; dead rows: never used, missing: steps no row allows). Nothing changes what the code does. */
function sec36() {
    type LcReport = ReturnType<ReturnType<typeof LC.attach>['report']>;
    const reps: LcReport[] = [];
    const mk = () => {
        const e = realEnv(), c = e.ctx;
        Object.assign(c, { ogarcopythelb: {}, core: null, played: 0, play: () => { c.played++; } });
        vm.runInContext('Object.assign(application, {' + mbMethods.map((m) => m[1]).join(',\n') + '}); application.hideMenu = function () {};', c);
        c.defaultmapsettings.multiboxAmount = 3;
        c.defaultmapsettings.mbAutoRespawn = false; c.legendmod.play = true; c.legendmod.clientVersionString = '3.708'; c.FB = { login() { } }; c.facebookRelogin = () => true;
        Object.assign(c.master, { context: 'google', accessTokenFB: null, accessTokenFBAt: 0, facebookLogin() { c.popups = (c.popups || 0) + 1; } });
        c.buffer = { Buffer: function (b: ArrayBuffer) { return Buffer.from(b); } as unknown as new (ab: ArrayBuffer) => Buffer };
        c.agarCaptcha = { requestCaptchaV3() { c.captchas = (c.captchas || 0) + 1; }, requestCaptcha() { } };
        /* the unit cell id of mb-ghosts.js (spect.js newID) */
        vm.runInContext((src.match(/var LM_UNIT_ID_STEP = \d+;/) || [''])[0] + '\n' + block('function lmUnitCellId('), c);
        return Object.assign(e, { c, R: c.lmMbPlayers, rec: LC.attach(c) });
    };
    const add = (e: ReturnType<typeof mk>, first?: boolean): SpectMock | null => {
        const u = first ? e.app.mbEnable() : e.app.mbAddPlayer();
        if (u) { u.nicks = 0; u.tokens = []; u.handleSendNick = () => { u.nicks++; return true; }; u.sendFbToken = (tk: string) => { u.tokens.push(tk); u.accessTokenSent = true; }; }
        return u;
    };
    const open = (u: SpectMock) => { u.socket.readyState = 1; u.socket.onopen!(); u.protocolKey = 5; u.clientKey = 7; };
    const msg = (u: SpectMock, bytes: number[]) => u.handleMessage(new DataView(Uint8Array.from(bytes).buffer));
    const hello = (u: SpectMock) => msg(u, [242, 0, 0, 0, 0]);
    const guest = (e: ReturnType<typeof mk>) => e.c.lmMbLoginCancelled(e.c.lmMbLoginReq('facebook'));
    const drop = (u: SpectMock) => { if (u.socket) { u.socket.readyState = 3; u.socket.closed = true; u.socket.onclose!(); } };
    const fire = (e: ReturnType<typeof mk>, id: number | null | undefined) => { const t = id ? e.timers.get(id) : undefined; if (t) { e.timers.delete(id!); t.fn(); } return !!t; };
    /* its own cell: the real opcode 32 and the cell's record (_lmOwnAdd / _lmAdoptOwn) */
    const own = (e: ReturnType<typeof mk>, u: SpectMock) => {
        const raw = 100 + (u._lmLife || 0), id = u.newID(raw);
        e.LM.indexedCells['' + id] = { id, spectator: u.number, _lmGen: u.connectionGeneration, isFood: false, removed: false };
        msg(u, [32, raw, 0, 0, 0]);
    };
    /* a whole world update with no own cell left (updateCells accepted it, as mbdeath.js 10c) */
    const lose = (u: SpectMock) => { u.updateCells = () => true; u.beforecalculation = () => { }; u.getOwnPlayerCells().length = 0; msg(u, [16]); };
    const end = (e: ReturnType<typeof mk>, title: string) => {
        const r = e.rec.report('ingamespect ' + title);
        reps.push(r);
        check('36. AUTH-1 ' + title + ': written = derived, no illegal unit / tile step, invariants 0 after each of ' + r.steps + ' steps', !r.problems.length, r.problems.join(' | '));
    };
    /* reconnect: a drop of a living unit, the backoff, an error's close, the give-up after 8, the failed unit chosen again */
    {
        const e = mk(), S = e.rec.step, u = add(e, true)!;
        S('add', () => { });
        S('socket open', () => open(u));
        S('hello (login popup)', () => hello(u));
        S('popup cancelled: guest', () => guest(e));
        S('own cell', () => own(e, u));
        S('drop while alive', () => drop(u));
        const ms = (e.timers.get(u.reconnectTimer!) || { ms: 0 }).ms;
        S('retry timer', () => fire(e, u.reconnectTimer));
        S('socket open', () => open(u));
        S('hello (a living one comes back)', () => hello(u));
        S('socket error', () => { u.socket.onerror!(); fire(e, u.socketErrorTimer); });
        S('its close', () => { if (u.socket && u.socket.onclose) u.socket.onclose(); });
        for (let i = 0; i < 9; i++) S('drop ' + i, () => { fire(e, u.reconnectTimer); drop(u); });
        const failed = e.R.stateName(u);
        S('chosen again: respawn of a failed unit', () => u.respawn());
        S('socket open', () => open(u));
        S('hello', () => hello(u));
        check('    ... backoff 1 s first (' + ms + '), FAILED after the give-up (' + failed + '), connects again on the user\'s choice, its login popup again (no token cached)',
            ms === 1000 && failed === 'FAILED' && e.R.stateName(u) === 'LOGIN_WAIT', e.R.stateName(u));
        end(e, 'reconnect');
    }
    /* spawn, death, manual respawn (inside the 2 s limit: kept, then refused; after it), ClearAll /
     * ClearOwned, Background auto-respawn on (the game over inside the limit, the death's fallback) */
    {
        const e = mk(), S = e.rec.step, u = add(e, true)!;
        S('add', () => { });
        S('socket open', () => open(u));
        S('hello (login popup)', () => hello(u));
        S('popup answered', () => { e.c.master.accessTokenFB = 'fb'; e.c.master.accessTokenFBAt = Date.now(); e.c.lmMbLoginDone(e.c.lmMbLoginReq('facebook')); });
        S('login answer (102 type 11)', () => u._lm102(11));
        S('own cell', () => own(e, u));
        S('game over while alive (ignored)', () => u._lm102(62));
        S('death (auto-respawn off)', () => lose(u));
        const dead = e.R.stateName(u);
        S('respawn inside the 2 s limit', () => u.respawn());
        S('its timer: the limit moved, once more', () => { u._lmLastSpawnReq = Date.now(); fire(e, u._lmAutoRespTimer); });
        S('its timer again: refused', () => { u._lmLastSpawnReq = Date.now(); fire(e, u._lmAutoRespTimer); });
        const refused = e.R.stateName(u);
        /* dead with Background auto-respawn off: a reconnect's hello leaves it dead; a respawn asked
         * for while the next socket connects: that socket's login answer spawns it */
        S('drop while dead', () => drop(u));
        S('retry', () => fire(e, u.reconnectTimer));
        S('socket open', () => open(u));
        S('hello: still dead', () => hello(u));
        S('login answer: still dead', () => u._lm102(11));
        const still = e.R.stateName(u);
        S('drop', () => drop(u));
        S('retry', () => fire(e, u.reconnectTimer));
        S('respawn while connecting', () => u.respawn());
        S('socket open', () => open(u));
        S('hello', () => hello(u));
        const n0 = u.nicks;
        S('login answer after the 2 s limit: its spawn', () => { u._lmLastSpawnReq = 0; u._lm102(11); });
        const nicks = u.nicks - n0;
        S('own cell', () => own(e, u));
        check('    ... dead, a reconnect: DEAD_IDLE (' + still + '); a respawn asked for while connecting: spawned by the login answer, ALIVE again (' + e.R.stateName(u) + ')',
            still === 'DEAD_IDLE' && e.R.stateName(u) === 'ALIVE' && nicks === 1, nicks);
        S('death', () => lose(u));
        S('respawn after the limit', () => { u._lmLastSpawnReq = 0; u.respawn(); });
        S('own cell', () => own(e, u));
        S('ClearAll (18)', () => msg(u, [18]));
        S('cells back', () => { u.getOwnPlayerCells().push({ id: 1, spectator: u.number }); u.updateCells = () => true; msg(u, [16]); });
        S('ClearOwned (20)', () => msg(u, [20]));
        S('game over during the reset', () => u._lm102(62, { life: u._lmLife, active: true }));
        e.c.defaultmapsettings.mbAutoRespawn = true;
        S('respawn', () => { u._lmLastSpawnReq = 0; u.respawn(); });
        S('own cell', () => own(e, u));
        S('death (auto-respawn on)', () => { u._lmLastSpawnReq = Date.now(); lose(u); });
        S('game over inside the limit', () => u._lm102(62));
        S('its auto-respawn after the limit', () => { u._lmLastSpawnReq = 0; fire(e, u._lmAutoRespTimer); });
        S('own cell', () => own(e, u));
        S('death, the fallback runs', () => { lose(u); u._lmLastSpawnReq = 0; fire(e, u._lmAutoRespTimer); });
        S('own cell', () => own(e, u));
        e.c.defaultmapsettings.mbAutoRespawn = false;
        check('    ... DEAD_IDLE after its death (' + dead + ') and after the refused respawn (' + refused + ')', dead === 'DEAD_IDLE' && refused === 'DEAD_IDLE');
        const v = add(e)!;
        S('P3 add', () => { });
        S('P3 socket open', () => open(v));
        S('P3 hello: a guest (P2 holds the login)', () => hello(v));
        S('P3 102 type 20 (no token sent: nothing)', () => v._lm102(20));
        end(e, 'spawn, death, respawn');
        /* a cached token the server refuses, the guest after it */
        const t = mk(), T = t.rec.step;
        t.c.master.accessTokenFB = 'old'; t.c.master.accessTokenFBAt = Date.now();
        const w = add(t, true)!;
        T('add', () => { });
        T('socket open', () => open(w));
        T('hello: the cached token', () => hello(w));
        T('token refused (102 type 20)', () => w._lm102(20));
        T('server closes', () => drop(w));
        T('retry', () => fire(t, w.reconnectTimer));
        T('socket open', () => open(w));
        T('hello: guest', () => hello(w));
        end(t, 'token refused, guest');
        /* AUTH-1 finding L1 (fixed by AUTH-2): a respawn that went out, its socket drops before the
         * life, the reconnect logs in with the cached token and its login answer (102 type 11) comes
         * within 2 s of that request. _lmSpawn('login') was refused by the 2 s limit (only a socket's
         * first 'hello' was exempt) and nothing waited for the limit (_lm102 defers only a game over):
         * dead in LOBBY, nothing pending, the respawn lost. Asked for while the next socket connects
         * (_lmIdleReq of that socket) it stuck in RESPAWN_REQUESTED instead. The login answer is now
         * the socket's first spawn as the hello is (_lmSpawnGen). MB-R12 still: a dead unit nothing
         * was asked for, or asked for on an earlier socket, is not spawned by the login answer. */
        const l = mk(), L = l.rec.step;
        l.c.master.accessTokenFB = 'fb'; l.c.master.accessTokenFBAt = Date.now();
        const x = add(l, true)!;
        L('alive', () => { open(x); hello(x); x._lm102(11); own(l, x); });
        L('death', () => lose(x));
        L('respawn sent', () => { x._lmLastSpawnReq = 0; x.respawn(); });
        L('drop before its life', () => drop(x));
        L('reconnect: hello sends the token', () => { fire(l, x.reconnectTimer); open(x); hello(x); });
        const n1 = x.nicks;
        L('login answer within 2 s of the request', () => x._lm102(11));
        const sent1 = x.nicks - n1, st1 = l.R.stateName(x);
        check('36. AUTH-1 L1: the login answer within 2 s of the last request spawns the unit (' + sent1 + ' sent, ' + st1 + ')', sent1 === 1 && st1 === 'RESPAWN_REQUESTED', sent1 + ' ' + st1);
        L('own cell', () => own(l, x));
        /* the variant: dead (Background auto-respawn off), the respawn asked for while the next socket connects */
        L('death', () => lose(x));
        L('drop while dead', () => drop(x));
        L('retry: connecting', () => fire(l, x.reconnectTimer));
        L('respawn while connecting, 2 s after a request', () => { x._lmLastSpawnReq = Date.now(); x.respawn(); });
        L('socket open, hello sends the token', () => { open(x); hello(x); });
        const asked = l.R.stateName(x), n2 = x.nicks;
        L('login answer within 2 s of the request', () => x._lm102(11));
        const sent2 = x.nicks - n2, st2 = l.R.stateName(x);
        check('36. AUTH-1 L1: a respawn asked for while connecting (' + asked + ') is spawned by that socket\'s login answer within 2 s (' + sent2 + ' sent, ' + st2 + ')',
            asked === 'RESPAWN_REQUESTED' && sent2 === 1 && st2 === 'RESPAWN_REQUESTED', asked + ' ' + sent2 + ' ' + st2);
        L('own cell', () => own(l, x));
        /* MB-R12: nothing asked for (dead, a reconnect), then asked for on a socket that dropped before its login */
        L('death', () => lose(x));
        L('drop, reconnect, hello', () => { drop(x); fire(l, x.reconnectTimer); open(x); hello(x); });
        const n3 = x.nicks;
        L('login answer within 2 s, nothing asked for', () => { x._lmLastSpawnReq = Date.now(); x._lm102(11); });
        const st3 = l.R.stateName(x);
        L('drop', () => drop(x));
        L('retry: connecting', () => fire(l, x.reconnectTimer));
        L('respawn while connecting', () => x.respawn());
        L('that socket drops before its login', () => drop(x));
        L('reconnect, hello', () => { fire(l, x.reconnectTimer); open(x); hello(x); });
        L('login answer of the next socket', () => x._lm102(11));
        const st4 = l.R.stateName(x);
        check('36. AUTH-1 L1 / MB-R12: no spawn by the login answer with nothing asked for (' + st3 + ') or asked for on an earlier socket (' + st4 + ')',
            x.nicks === n3 && st3 === 'DEAD_IDLE' && st4 === 'DEAD_IDLE', (x.nicks - n3) + ' ' + st3 + ' ' + st4);
        end(l, 'L1 login answer inside the 2 s limit');
    }
    /* sessions: a server change (every unit closed with the connection), a mode change and a private
     * server, Practice and a replay (a unit's reconnect refused there: offline), multibox off */
    for (const kind of ['server change', 'mode change', 'Practice', 'replay', 'multibox off']) {
        const e = mk(), S = e.rec.step, u = add(e, true)!, v = add(e)!;
        S('add P2, P3', () => { });
        S('Full Map on', () => { e.app.setShowFullSpectator(); e.fullOf().forEach(e.handshake); });
        S('open', () => { open(u); open(v); });
        S('hello', () => { hello(u); guest(e); hello(v); });
        S('P2 lives', () => own(e, u));
        S('P3 drops (its reconnect pending)', () => drop(v));
        if (kind === 'server change') S('LM.flushSpecsData', () => e.LM.flushSpecsData());
        else if (kind === 'multibox off') S('LM._lmMbStop', () => e.LM._lmMbStop());
        else if (kind === 'mode change') {
            S('Teams: the grid suspended', () => { e.LM.gameMode = ':teams'; e.LM.addSpect(); });
            S('FFA again', () => { e.LM.gameMode = ':ffa'; e.LM.addSpect(); e.fullOf().forEach(e.handshake); });
            S('private server: the grid closes quietly', () => { e.LM.integrity = false; e.LM.addSpect(); });
            S('back', () => { e.LM.integrity = true; e.LM.addSpect(); });
            S('new server', () => e.LM.flushSpecsData());
        } else {
            S(kind + ' starts', () => { if (kind === 'Practice') e.c.LMPractice = { on: true }; else e.c._lmEvReplayOn = true; e.LM.addSpect(); });
            S('P3\'s reconnect refused there', () => fire(e, v.reconnectTimer));
            const off = e.R.stateName(v);
            S('P2 drops there, its reconnect refused', () => { drop(u); fire(e, u.reconnectTimer); });
            S(kind + ' ends', () => { if (kind === 'Practice') e.c.LMPractice.on = false; else e.c._lmEvReplayOn = false; e.LM.addSpect(); });
            S('P3 chosen again', () => v.respawn());
            check('    ... ' + kind + ': a unit\'s reconnect there leaves it offline (' + off + ')', off === 'FAILED', off);
            S('the main connection leaves', () => e.LM.flushSpecsData());
        }
        S('old timers run', () => { for (const [id, t] of [...e.timers]) if (!t.repeat && t.ms > 100) fire(e, id); });
        check('    ... ' + kind + ': P2 / P3 end ' + e.R.stateName(u) + ' / ' + e.R.stateName(v), e.R.stateName(u) === 'REMOVED' && e.R.stateName(v) === 'REMOVED');
        end(e, kind);
    }
    /* Full Map beside a living unit: views, a stall and its renewal, 114, 85, a tile that gives up and
     * lmFullMapRetry, a unit added with Full Map on, Full Map off */
    {
        const e = mk(), S = e.rec.step, u = add(e, true)!;
        S('add', () => { open(u); hello(u); guest(e); own(e, u); });
        S('Full Map on', () => { e.app.setShowFullSpectator(); e.fullOf().forEach(e.handshake); });
        const t = e.fullOf(), now = Date.now();
        /* a fresh, verified view at its target (section 11's live) */
        const live = (s: SpectMock) => { s._lmOri = 'VERIFIED'; const raw = s._lmTileRaw(now); s.viewX = raw[0]; s.viewY = raw[1]; s.scale = 0.4; s._lmCamAt = now; s.time = s._lmWorldAt = now; };
        S('views: moving, then live', () => { t.forEach((s) => { s._lmOri = 'VERIFIED'; s._lmCamAt = now; s.time = s._lmWorldAt = now; }); e.c.lmFullMapHealth(); t.forEach(live); e.c.lmFullMapHealth(); });
        S('calibrating', () => { t[4]._lmOri = ''; e.c.lmFullMapHealth(); live(t[4]); e.c.lmFullMapHealth(); });
        S('stalled', () => { t[0]._openedAt = now - 20000; t[0]._lmCamAt = t[0].time = t[0]._lmWorldAt = now - 20000; e.c.lmFullMapHealth(); });
        /* AUTH-3: the written state follows without a read (lmFullMapHealth): its socket closing
         * (onclose; on 99fe09582 the one tile lag step of section 36), and what only time changes,
         * written by the tile's own tick (lib/lifecycle-cover.js fails any lag) */
        S('its socket closes (not read yet)', () => drop(t[0]));
        /* its tick: its entry of the shared run (net-tick.js) runs _lmTileTick */
        const tick = (s: SpectMock) => { if (s.staticPositionController == null) throw new Error('no tile tick'); s._lmTileTick(); };
        S('views get old (not read): its tick writes stalled', () => { t[5]._openedAt = now - 20000; t[5]._lmCamAt = t[5].time = t[5]._lmWorldAt = now - 20000; tick(t[5]); });
        const old = t[5]._lmTileState;
        S('a fresh view again (not read): its tick writes live', () => { live(t[5]); tick(t[5]); });
        check('36. AUTH-3: a tile\'s written state without a read: stalled when its views got old (' + old + '), live again with a fresh one (' + t[5]._lmTileState + ')',
            old === 'stalled' && t[5]._lmTileState === 'live', old + ' ' + t[5]._lmTileState);
        S('read', () => e.c.lmFullMapHealth());
        S('reconnect', () => { fire(e, t[0].reconnectTimer); e.c.lmFullMapHealth(); });
        S('114, no fresh view: refused', () => { msg(t[1], [114]); t[1]._lmCamAt = 0; fire(e, t[1]._lmRefuseTimer); });
        S('85', () => msg(t[2], [85]));
        S('a tile gives up', () => { for (let k = 0; k < 9 && t[3].socket; k++) { drop(t[3]); if ((e.timers.get(t[3].reconnectTimer!) || { ms: 0 }).ms > 30000) break; fire(e, t[3].reconnectTimer); } });
        S('lmFullMapRetry', () => e.c.lmFullMapRetry());
        S('health', () => e.c.lmFullMapHealth());
        S('P3 added with Full Map on', () => { const v = add(e)!; open(v); hello(v); own(e, v); });
        S('Full Map off', () => e.app.setShowFullSpectator());
        end(e, 'Full Map');
    }
    /* Add Player to the maximum, a lower and a higher maximum, captcha 87 / 85 of a unit, removals */
    {
        const e = mk(), S = e.rec.step, u = add(e, true)!, v = add(e)!;
        let w: SpectMock | null = null;
        S('P2, P3 live', () => { [u, v].forEach((x) => { open(x); hello(x); }); guest(e); own(e, u); own(e, v); });
        S('P4 refused at the maximum 3', () => { w = add(e); });
        const refused = (w as unknown) === null;
        S('the maximum 2: nothing closed', () => { e.c.defaultmapsettings.multiboxAmount = 2; add(e); });
        S('the maximum 6: P4, P5', () => { e.c.defaultmapsettings.multiboxAmount = 6; w = add(e)!; const b = add(e)!; [w, b].forEach((x) => { open(x); hello(x); }); });
        S('P4 captcha 87', () => msg(w!, [87]));
        S('P4 captcha 85: removed', () => msg(w!, [85]));
        S('P3 removed (alive)', () => e.app.mbRemovePlayer(v.slotId));
        S('P2 dies, removed (dead)', () => { lose(u); e.app.mbRemovePlayer(u.slotId); });
        check('    ... P4 refused at the maximum (' + refused + '), removed after its captcha 85 (' + e.R.stateName(w!) + '), ' + e.R.count() + ' players left',
            refused && e.R.stateName(w!) === 'REMOVED' && e.c.captchas === 1 && e.R.count() === 2);
        S('Add Player again', () => { const x = add(e)!; open(x); hello(x); });
        S('multibox off', () => e.LM._lmMbStop());
        end(e, 'players');
    }
    /* AUTH-3: lmSetMbUnit's takes reads the written state (lmMbStatus(u, true), offline: FAILED /
     * REMOVED), also inside onclose: a script that sets the focus on the unit whose socket drops,
     * from its 'playerDisconnected' event (no socket, no reconnect timer yet: offline by its flags),
     * does not get it (P1 keeps it); reconnecting it does; after the give-up not; removed not. lib/lifecycle-cover.js
     * compares every such read with the flags (a difference fails end()). */
    {
        const e = mk(), S = e.rec.step, u = add(e, true)!, v = add(e)!, c = e.c;
        let inClose: number | null | undefined;
        S('P2, P3 live', () => { [u, v].forEach((x) => { open(x); hello(x); }); guest(e); own(e, u); own(e, v); });
        S('P2 in focus', () => c.lmSetMbUnit(u.number));
        const f0 = c.multiboxPlayerEnabled;
        c.LMEvents.on('playerDisconnected', () => { if (inClose === undefined) { c.lmSetMbUnit(u.number); inClose = c.multiboxPlayerEnabled; } });
        S('P2 drops: a script sets the focus on it from playerDisconnected', () => drop(u));
        S('P2 chosen while reconnecting', () => c.lmSetMbUnit(u.number));
        const f1 = c.multiboxPlayerEnabled;
        S('P2 gives up', () => { for (let k = 0; k < 9 && e.R.stateName(u) !== 'FAILED'; k++) { fire(e, u.reconnectTimer); drop(u); } });
        const f2 = c.multiboxPlayerEnabled;
        S('P2 chosen while FAILED: refused', () => c.lmSetMbUnit(u.number));
        const f3 = c.multiboxPlayerEnabled;
        S('P3 in focus, removed', () => { c.lmSetMbUnit(v.number); e.app.mbRemovePlayer(v.slotId); c.lmSetMbUnit(v.number); });
        end(e, 'focus');
        const r = reps[reps.length - 1];
        check('36. AUTH-3 focus: P2 in focus (' + f0 + '); from its playerDisconnected it is offline: the focus stays on P1, who plays (' + inClose + '); reconnecting it takes it (' + f1 +
            '); FAILED it does not (' + f2 + ', ' + f3 + '); P3 removed none (' + c.multiboxPlayerEnabled + '); ' + r.liveReads + ' written status reads (offline ' + r.liveOffline + ')',
            f0 === u.number && (inClose as number | null) === null && f1 === u.number && f2 !== u.number && f3 === f2 && c.multiboxPlayerEnabled !== v.number && r.liveOffline > 0,
            [f0, inClose, f1, f2, f3, c.multiboxPlayerEnabled].join());
    }
    const all = LC.merge(reps.concat(lcReps as LcReport[]));
    console.log('info 36. AUTH-1 coverage of ' + all.steps + ' steps (and the scenes of section 11): ' + LC.summary(all));
}

/* 26w. M6: the World Spectate button follows the server boxes the menu has (#server-ws, #server-token):
 * an Expanding Land address typed before connecting shows it (it read a box no menu has) */
function sec26w() {
    const upd = block('                function updateWorldSpecButton() {'), sty = block('                function _applyWorldSpecStyle($btn) {');
    const ids = (src.match(/<input id="(server-[a-z]+)"/g) || []).map((m) => m.slice(11, -1));
    if (!upd || !sty) { check('26w. World Spectate button updater found', false); return; }
    const boxes = (upd.match(/\$\("#([\w-]+)"\)/g) || []).map((m) => m.slice(4, -2)).filter((b) => b !== 'btn-full-map-spec');
    check('26w. the World Spectate updater reads only boxes the menu makes (' + boxes.join() + ' of ' + ids.join() + ')', boxes.length > 0 && boxes.every((b) => ids.indexOf(b) >= 0), boxes.join());
    const run = (vals: Record<string, string>) => {
        const c = Object.assign({ shown: null as boolean | null, legendmod: { serverType: 'agario', ws: '' }, lmT: (k: string) => k, _lmG1s: (k: string) => k, $: undefined as unknown }, HOST);
        const jq = (sel: string) => ({ val: () => vals[sel.slice(1)] || '', outerHeight: () => 0, html() { return this; }, attr() { return this; }, css() { return this; }, show() { c.shown = true; return this; }, hide() { c.shown = false; return this; } });
        c.$ = jq;
        vm.createContext(c);
        vm.runInContext(sty + '\n' + upd + '\nupdateWorldSpecButton();', c);
        return c.shown;
    };
    check('    ... an Expanding Land address in the token box or the address box shows the button, an agar.io one hides it',
        run({ 'server-token': 'wss://ffa.legendmod.ml:8080' }) === true && run({ 'server-ws': 'wss://x.expanding.land/' }) === true && run({ 'server-token': 'abc123' }) === false);
}

/* 37. #93 FM-PATCH-01/02: constructor failures, unchanged-crowd recovery, eligibility loss while pending,
 * stale nonempty board rejection, socket readiness, manual retry isolation/missing-slot repair, and status/access refresh */
function sec93() {
    {
        /* Tile constructor throw at index 0 & index 5: preserves built tiles, backs off round, no 15-socket fan-out, recovers after cooldown */
        const e = realEnv();
        let throwAt = 0, calls = 0;
        const origCreate = e.ctx.createLegendWebSocket;
        e.ctx.createLegendWebSocket = (url: string) => {
            const idx = calls++;
            if (idx === throwAt) throw new Error('ctor boom ' + idx);
            return origCreate(url);
        };
        const errs: string[] = [];
        e.ctx.console.error = (...a: unknown[]) => errs.push(a.join(' '));
        e.app.setShowFullSpectator();
        const atZeroTiles = e.ctx.spects.filter((s) => !s.player).length;
        const retryAt1 = e.LM._lmSpecRetryAt!;
        /* Unchanged board while in cooldown does not fan out; after cooldown it builds slots 0..4 and stops at index 5 */
        e.LM._lmFullMapCrowdCheck();
        const duringCooldown = calls;
        throwAt = 6; /* slot 0..4 succeed cleanly on round 2, 6th call (slot 5) throws */
        e.LM._lmSpecRetryAt = Date.now() - 1;
        e.LM._lmFullMapCrowdCheck();
        const atFiveTiles = e.ctx.spects.filter((s) => !s.player).length;
        /* Unchanged crowd after cooldown repairs missing slots 5..14 without re-creating 0..4 */
        throwAt = -1;
        e.LM._lmSpecRetryAt = Date.now() - 1;
        e.LM._lmFullMapCrowdCheck();
        const fullTiles = e.ctx.spects.filter((s) => !s.player).length;
        check('37. #93 constructor exception at 0 & 5: keeps existing tiles, throttles round, repairs missing slots on unchanged crowd',
            atZeroTiles === 0 && retryAt1 > Date.now() && duringCooldown === 1 && atFiveTiles === 5 && fullTiles === 15 &&
            e.LM._lmSpecRetryFailures === 0 && e.LM._lmSpecRetryAt === 0 && errs.length === 2,
            JSON.stringify({ atZeroTiles, duringCooldown, atFiveTiles, fullTiles, fail: e.LM._lmSpecRetryFailures, errs: errs.length }));
    }
    {
        /* Missing grid with unchanged crowd recovers; eligibility loss turns off and preserves unit;
         * stale nonempty board rejected; socket/live readiness gate */
        const e = realEnv();
        e.ctx.addBox(); const unit = e.ctx.spects[0];
        e.app.setShowFullSpectator();
        const dropped = e.ctx.spects.filter((s) => !s.player);
        e.ctx.spects = [unit];
        dropped.forEach((t) => t.closeConnection());
        e.LM._lmFullMapCrowdCheck();
        const recovered = e.ctx.spects.filter((s) => !s.player).length === 15;
        /* Eligibility lost while pending */
        const p = realEnv();
        p.LM._lmFullMapCrowd = undefined; p.LM._lmLbSeq = 0;
        p.app.setShowFullSpectator();
        p.ctx.proLicenceUID = null;
        p.LM.leaderboard = [{ nick: 'a' }]; p.LM._lmLbSeq = 1; p.LM._lmFullMapCrowdCheck();
        const deniedPending = p.ctx.lmSpecMode === 'off' && p.ctx.spects.filter((s) => !s.player).length === 0;
        /* Stale nonempty board (lbSeq != connectSeq) and socket readiness gate */
        const g = realEnv();
        g.LM._connectSeq = 3; g.LM._lmLbSeq = 2; g.LM._lmFullMapCrowd = undefined;
        g.LM.leaderboard = [{ nick: 'stale' }]; g.LM._lmFullMapCrowdCheck();
        const staleRejected = g.LM._lmFullMapCrowd === undefined;
        g.LM._lmLbSeq = 3; g.LM.isSocketOpen = () => false;
        g.app.setShowFullSpectator();
        g.LM._lmFullMapCrowdCheck();
        const waitSocket = g.ctx.lmSpecMode === 'full' && g.ctx.spects.length === 0;
        g.LM.isSocketOpen = () => true; g.LM._lmFullMapCrowdCheck(); g.LM.addSpect();
        const openedReady = g.ctx.spects.filter((s) => !s.player).length === 15;
        check('37. #93 recovery on unchanged crowd, denied pending cleanup, stale nonempty board rejection & socket gate',
            recovered && deniedPending && staleRejected && waitSocket && openedReady && !unit.closedByUser,
            JSON.stringify({ recovered, deniedPending, staleRejected, waitSocket, openedReady }));
    }
    {
        /* Manual lmFullMapRetry isolates per-tile connect throw, skips refused/captcha, repairs constructor-missing slots, and gates off/disconnected/denied */
        const e = realEnv();
        let boomTile = 1;
        e.app.setShowFullSpectator();
        const tiles = e.ctx.spects.filter((s) => !s.player);
        (tiles[0] as unknown as { _lmTileTo: (a: string, b: string, c: string) => void })._lmTileTo('failed', 'x', 'x'); (tiles[0] as { socket: SocketMock | null }).socket = null;
        (tiles[1] as unknown as { _lmTileTo: (a: string, b: string, c: string) => void })._lmTileTo('failed', 'x', 'x'); (tiles[1] as { socket: SocketMock | null }).socket = null;
        (tiles[2] as unknown as { _lmTileTo: (a: string, b: string, c: string) => void })._lmTileTo('refused', 'x', 'x'); (tiles[2] as { socket: SocketMock | null }).socket = null;
        /* Also remove tile 14 cleanly so _lmFullMapMissing() is true */
        tiles[14].closeConnection();
        e.ctx.spects = e.ctx.spects.filter((s) => s !== tiles[14]);
        e.ctx.LM._lmSpecRetryAt = Date.now() + 60000;
        e.ctx.console.error = () => { };
        const origCreate = e.ctx.createLegendWebSocket;
        e.ctx.createLegendWebSocket = (url: string) => {
            if (boomTile-- === 0) throw new Error('manual retry boom');
            return origCreate(url);
        };
        const restarted = e.ctx.lmFullMapRetry();
        const t0After1 = tiles[0]._lmTileState, t1After1 = tiles[1]._lmTileState, t1cAfter1 = tiles[1].closedByUser, t2After1 = tiles[2]._lmTileState;
        const has14 = e.ctx.spects.some((s) => !s.player && s.tile === 14);
        /* Second call recovers the previously throwing failed slot (now healthy), third leaves refused slot untouched, denied turns off */
        const second = e.ctx.lmFullMapRetry();
        const third = e.ctx.lmFullMapRetry();
        e.ctx.proLicenceUID = null;
        const deniedRet = e.ctx.lmFullMapRetry();
        check('37. #93 lmFullMapRetry isolates throw, keeps refused untouched, repairs missing slots & shuts down on denied',
            restarted === 1 && t0After1 === 'connecting' && t1After1 === 'failed' && t1cAfter1 === false &&
            t2After1 === 'refused' && has14 && second === 1 && third === 0 && deniedRet === 0 && e.ctx.lmSpecMode === 'off',
            JSON.stringify({ restarted, t0After1, t1After1, t1cAfter1, t2After1, has14, second, third, deniedRet, mode: e.ctx.lmSpecMode }));
    }
    {
        /* runtime-globals lmFullMapStatus, lmWorldDom('specStatus') & lmSpecAccessRefresh contract */
        const rgSrc = _lmReadSource('LMexpress/engine/core/boot/runtime-globals.js');
        const stFn = ['function lmFullMapStatus(', 'function lmWorldDom(']
            .map((m) => { const i = rgSrc.indexOf(m); let d = 0; for (let k = rgSrc.indexOf('{', i); k < rgSrc.length; k++) { if (rgSrc[k] === '{') d++; else if (rgSrc[k] === '}' && !--d) return rgSrc.slice(i, k + 1); } return ''; })
            .join('\n');
        const attrs: Record<string, string> = {};
        const classes = new Set<string>();
        const btn = {
            style: { display: '' }, title: '', dataset: {} as Record<string, string>,
            setAttribute(k: string, v: unknown) { attrs[k] = String(v); },
            getAttribute(k: string) { return attrs[k] ?? null; },
            classList: { toggle(c: string, on?: boolean) { if (on) classes.add(c); else classes.delete(c); } }
        };
        interface RgCtx {
            window: RgCtx | null; lmSpecMode: string; proLicenceUID: string; clanTagLc: string;
            document: { getElementById: (id: string) => typeof btn | null };
            $: () => { val: () => string; show(): unknown; hide(): unknown };
            lmT: (k: string, a?: unknown[]) => string;
            lmFullMapHealth: () => Record<string, number>;
            legendmod: Record<string, unknown>;
            lmWorldDom?: (k: string) => boolean;
            lmSpecAccessRefresh?: () => void;
        }
        const rgCtx: RgCtx = {
            window: null, lmSpecMode: 'full', proLicenceUID: 'p1', clanTagLc: 'zzx',
            document: { getElementById: (id: string) => (id === 'set-fullSpectator' ? btn : null) },
            $: () => ({ val: () => '', show() { btn.style.display = ''; return this; }, hide() { btn.style.display = 'none'; return this; } }),
            lmT: (k: string, a?: unknown[]) => (a && a.length ? k + ':' + a.join('/') : k),
            lmFullMapHealth: () => ({ planned: 15, covering: 10, contributing: 10, failed: 1, refused: 0, captcha: 0, stalled: 0, missing: 4 }),
            legendmod: {
                ws: 'wss://eu.agar.io', integrity: true, serverType: 'agario', mapOffsetFixed: true,
                _lmFullMapCrowd: false, _lmLbSeq: 1, _connectSeq: 1,
                _lmSpecEligible: () => !!rgCtx.proLicenceUID,
                _lmSpecLocal: () => false, _lmFullMapModeOff: () => false,
                isSocketOpen: () => true, _lmConnIs: (k: string) => k === 'live',
                addSpect() { lmWorldDomCalls++; }
            }
        };
        let lmWorldDomCalls = 0;
        rgCtx.window = rgCtx;
        vm.createContext(rgCtx);
        vm.runInContext(stFn + '\nwindow.lmSpecAccessRefresh = ' + rgSrc.slice(rgSrc.indexOf('window.lmSpecAccessRefresh = ') + 'window.lmSpecAccessRefresh = '.length, rgSrc.indexOf('};', rgSrc.indexOf('window.lmSpecAccessRefresh = ')) + 1), rgCtx);
        const stOk = rgCtx.lmWorldDom!('specStatus');
        const degradedOk = stOk === true && attrs['aria-pressed'] === 'true' && btn.dataset.lmFullmapStatus === 'degraded' &&
            btn.title === 'pkg.fmg4w.fmDegraded:10/15' && classes.has('lm-fullmap-requested');
        rgCtx.lmSpecAccessRefresh!();
        check('37. #93 lmFullMapStatus/specStatus & lmSpecAccessRefresh expose aria/tooltip/dataset without touching .active',
            degradedOk && lmWorldDomCalls === 1, JSON.stringify({ stOk, attrs, ds: btn.dataset, title: btn.title, lmWorldDomCalls }));
    }
    {
        /* #93 Gap #93-2: #set-fullSpectator HUD status clears cleanly when switching 'full' -> 'ingame' or 'off' */
        const e = realEnv();
        const attrs: Record<string, string> = {};
        const classes = new Set<string>();
        const btn = {
            style: { display: '' }, title: '', dataset: {} as Record<string, string>,
            setAttribute(k: string, v: unknown) { attrs[k] = String(v); },
            getAttribute(k: string) { return attrs[k] ?? null; },
            classList: { toggle(c: string, on?: boolean) { if (on) classes.add(c); else classes.delete(c); } }
        };
        e.ctx.document = { getElementById: (id: string) => (id === 'set-fullSpectator' ? btn : null) };
        e.ctx.lmFullMapHealth = (() => ({ planned: 15, covering: 0, contributing: 0, failed: 0, refused: 0, captcha: 0, stalled: 0, missing: 15 })) as unknown as RealCtxMock['lmFullMapHealth'];
        const cleared = () => e.ctx.lmSpecMode !== 'full' && attrs['aria-pressed'] === 'false' &&
            btn.dataset.lmFullmapStatus === 'off' && btn.title === 'pkg.fmg4w.fmOff' &&
            attrs['aria-label'] === 'pkg.fmg4w.fmOff' && !classes.has('lm-fullmap-requested');

        e.app.setShowFullSpectator();
        const setOk = e.ctx.lmSpecMode === 'full' && attrs['aria-pressed'] === 'true' &&
            btn.dataset.lmFullmapStatus === 'connecting' && btn.title !== 'pkg.fmg4w.fmOff' &&
            classes.has('lm-fullmap-requested');

        e.app.setShowIngameSpectator();
        const afterShowIngame = (e.ctx.lmSpecMode as string) === 'ingame' && cleared();

        e.app.setFullSpectator();
        const restoredOk = e.ctx.lmSpecMode === 'full' && attrs['aria-pressed'] === 'true' && classes.has('lm-fullmap-requested');

        e.app.setIngameSpectator();
        const afterIngameBtn = (e.ctx.lmSpecMode as string) === 'ingame' && cleared();

        e.app.setFullSpectator();
        e.app.setShowFullSpectator();
        const afterOff = (e.ctx.lmSpecMode as string) === 'off' && cleared();

        check('37. #93 Gap #93-2: #set-fullSpectator attributes/title/class clear on full -> ingame and full -> off',
            setOk && afterShowIngame && restoredOk && afterIngameBtn && afterOff,
            JSON.stringify({ setOk, afterShowIngame, restoredOk, afterIngameBtn, afterOff, attrs, ds: btn.dataset, title: btn.title }));
    }
}

sec26().then(() => {
    sec26w();
    sec26h();
    sec27();
    sec36();
    sec93();
    const e = LC.end();
    check('LC end: every scenario of ' + e.contexts + ' contexts ends with 0 illegal unit steps and 0 drift (lmMbPlayers.unitTo enforcing)', e.contexts > 0 && !e.illegal && !e.drift, e.illegal + ' illegal, ' + e.drift + ' drift, last ' + e.last);
    console.log(failed ? 'FAILED ' + failed : 'all ingamespect checks passed');
    process.exit(failed ? 1 : 0);
}, (err: unknown) => { console.error((err as { stack?: string })?.stack || err); process.exit(1); });
