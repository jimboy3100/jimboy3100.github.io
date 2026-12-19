/* LMEvents 'multiboxSwap' for every change of the multibox unit you control, with the real code cut
 * out of ogario/ogario.v4.js (LMEvents, lmSetMbUnit, application.multiboxchange / multiboxback) and
 * ogario/spect.js (terminate, beforecalculation). The event came only from the swap / back hotkeys and
 * the switch after the main player died, so the phone P1/P2 indicator kept the old unit when the
 * controlled unit died or a unit took the focus at its spawn.
 * Cases: a focused unit dies while the main player lives (back to 0) or is dead (to the next living
 * unit, one event, not 0 and then the unit), the first spawn of a unit takes the focus, a unit dying
 * without the focus and a respawn of the focused unit send nothing, swap / back send one event each,
 * a Full Map tile (player false) is never taken for a surviving unit, a switch made while a unit's
 * first spawn is held (spect.js _lmSpawnHold) is not undone when that spawn goes through.
 * Also the video skin sound (video-skins.js lmVideoSkinRegistry) on a switch and on a unit's close.
 * node developers/tests/mbswap.js [ogario.v4.js] [spect.js] */
'use strict';
import sourcePaths = require('./lib/source-paths');
import testHelpers = require('./lib/test-helpers');
import fs = require('fs');
import path = require('path');
import vm = require('vm');
/* every context's unit machine at the end: no illegal step, no drift (lib/lifecycle-cover.js watch) */
import LCW = require('./lib/lifecycle-cover');
import MB = require('./lib/mbplayers');
import hostHelpers = require('./lib/host-helpers');
import sourceAst = require('./lib/source-ast');
/* scenario groups (lib/test-helpers.ts scenarioGroups): --group=<name>[,<name>] runs the shared fixtures (the top-level code
 * outside the scenario blocks) and those groups only, --groups lists them; without either every group runs (the complete suite) */
const groups = testHelpers.scenarioGroups(['focus', 'switch', 'respawn', 'profiles', 'views', 'economy', 'observations', 'input', 'lifecycle', 'mobile']);

LCW.watch();
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const { braceBlock: block, advanceClock } = testHelpers;
const read = (p: string): string => _lmReadSource(p).replace(/\r\n/g, '\n');
/* the engine and Spect sources to test (default: this checkout's); the --group / --groups flags are not paths */
const posArgs = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const v4 = read(posArgs[0] || _lmResolvePath('ogario/' + ('ogario.v4.js')));
const sp = read(posArgs[1] || _lmResolvePath('ogario/' + ('spect.js')));
let failed = 0;
interface SwapEvent {
    unit: number;
    previous: number;
    slot: number;
    previousSlot: number;
    context: string;
}
interface SwapUnit {
    number: number;
    player: boolean;
    active: boolean | null;
    cells: number;
    respawns: number;
    socket: { readyState?: number; OPEN?: number } | null;
    slotId?: number | string;
    slotEpoch?: number;
    tile?: number;
    reconnectTimer?: number | null;
    openSecond?: boolean;
    playerX?: number;
    playerY?: number;
    fixX?: number;
    fixY?: number;
    connectionGeneration?: number | undefined;
    _lmHeld?: boolean;
    _lmSpawnHold?: (now?: number) => boolean;
    _lmRespKind?: string;
    _lmCancelAutoResp?: () => void;
    _lmAimPt?: { x: number; y: number; life: number; gen: number } | null;
    _lmLife?: number | undefined;
    _lmCentreLife?: number | undefined;
    _lmRemoved?: boolean;
    _lmFocusWait?: number;
    _lmReadyFocusToken?: object | null;
    _lmWantFocusAt?: number;
    _lmFocusOnSpawn?: boolean;
    _lmAutoRespTimer?: number | null;
    _lmLastSpawnReq?: number;
    _lmSpawnedOnce?: boolean;
    _lmHasSpawned?: boolean;
    _lmRespAuth?: { origin: string; slotEpoch: unknown; connectionGeneration: number; life: number };
    _lmUnitState?: number;
    sends?: number;
    sendOk?: boolean;
    /* MB-RESPAWN: Spect.rejoin, its fake connect's counts and the flags it sets */
    rejoin?: () => boolean;
    connects?: number;
    oldSockets?: unknown[];
    connectionOpened?: boolean;
    _lmIdleReq?: number;
    _lmDeadIdle?: boolean;
    _lmSpawnGen?: number;
    _lmResetGen?: number;
    _lmCtlSeq?: number;
    _lmSpawn?: (kind: string) => boolean;
    /* MB-WAIT: the real Spect#onclose */
    onclose?: (socket: unknown, generation: number | undefined) => void;
    /* the saved account's refresh of this socket (spect/mb-login.js), and the spawn test that reads it */
    _lmAccGen?: number;
    _lmSpawnOk?: (kind: string) => boolean;
    terminate(reason?: string, why?: string): void;
    beforecalculation(): void;
    _lmFocusWithOwnCells?: () => void;
    _lmReadyFocusDue?: () => boolean;
    _lmScheduleReadyFocus?: () => void;
    respawn(): void;
    sendCursor(): void;
    _lmUnitSync(why: string): void;
    _lmManualPend(): boolean;
    _lmArmAutoResp(delay?: number): boolean;
    transformReady?: () => boolean;
    _lmRefreshProfileSkin?: () => void;
}
interface SwapCtx extends vm.Context {
    window: SwapCtx;
    menuShown: number;
    spects: SwapUnit[];
    multiboxPlayerEnabled: number | null;
    defaultmapsettings?: Record<string, unknown>;
    defaultSettings?: Record<string, unknown>;
    legendmod: {
        play: boolean;
        isSpectateEnabled?: boolean;
        multiBoxPlayerExists?: boolean;
        cursorX?: number;
        cursorY?: number;
        distX?: number;
        distY?: number;
        viewXTrue?: number;
        viewYTrue?: number;
        vector?: number[][];
        vnr?: number;
        pause?: boolean;
        socket?: { readyState?: number } | null;
        _lmConnState?: string;
        _isWorldSpectating?: boolean;
        _lmLife?: number | undefined;
        _connectSeq?: number | undefined;
        _lmAimPt?: { x: number; y: number } | null;
        _lmLastSpawnDispatch?: { kind: string; reason?: string } | null;
        playerCells?: unknown[];
        serverType?: string;
        integrity?: boolean;
        protocolKey?: number;
        clientKey?: number;
        dance?: boolean;
        sendPosition(a?: unknown, b?: unknown, c?: unknown, d?: unknown): void;
        sendMessage?: (v: DataView) => boolean;
        resetTargetPosition?: () => void;
    };
    application: {
        mbSlots?: Array<number | null>;
        multiboxchange(): boolean;
        multiboxback(): boolean;
        mbSelectAdjacent(dir: number): void;
        mbSelectPlayer(slot: number): boolean;
        _lmMbFocus(target: unknown): void;
        hideMenu?(): void;
        showMenu?(): void;
        quickResp?(): void;
        _lmQuickReq?: unknown;
        _lmQuickValid?: (r: unknown) => boolean;
        macroFeed?(on: boolean): void;
        macroFeedActive?: boolean;
        macrobotFeed?(on: boolean): void;
        macrobotFeedActive?: boolean;
        macroFeedPerm?(on: boolean): void;
        feedIntervalPerm?: unknown;
        setPause?(): void;
        pause?: boolean;
        split16?(): void;
        dance?(on: boolean): void;
        limitPosition?(on: boolean): void;
        _lmLifeStartAt?: number;
    };
    lmMbPlayers: {
        activeSlot: number;
        focusSeq?: number;
        reserve(): { slotId: number; slotEpoch: number };
        attach(u: SwapUnit): void;
        /* #118: the Play of a user's choice of the dead P1 and the switch keys' respawn test */
        _lmP1Play?: { at: number } | null;
        switchRecoverable?(p: unknown): boolean;
        selectPlayer?(target: unknown, why?: string): boolean;
        setDeathMenuAt?(at: number): void;
        selectWhy?: string;
        p1Pending(now?: number): boolean;
        settleP1Focus(force?: boolean): boolean;
        clearP1Focus(): void;
        unitTo?(u: SwapUnit, next: number, why: string): boolean;
        stateName?(p: unknown): string;
        ST?: Record<string, number>;
    } & Parameters<typeof LCW.put>[0];
    LMEvents: { on(ev: string, fn: (d: SwapEvent) => void): void };
    Unit: new (n: number | { number: number; player: boolean }) => SwapUnit;
    lmMbPendingUnit?: () => SwapUnit | null;
    lmSetMbUnit(n: number): void;
    lmMbRemoveUnit(u: SwapUnit | null, why: string): void;
    lmMbFocused(): SwapUnit | null;
    lmMbSteersLiving?: () => boolean;
    lmMbAutoFocusOk(u: SwapUnit): boolean;
    _lmMbDeathMenuAt?: number;
    MultiPending?: unknown;
    play?: () => void;
    sent?: string[];
    tick?: () => void;
    followStraight?: boolean;
    lockPosition?: boolean;
    _lmLockBy?: { to: SwapUnit } | null;
    multiboxFollowMouse?: boolean;
    __views?: Array<{ slot: unknown; player: unknown; dv: DataView }>;
    _now?: number;
    _lmMacroFeedHeld?: () => boolean;
    _lmMobileFeedHeld?: () => boolean;
    _lmHooks?: { on(n: string, f: (d: { lost?: boolean }) => void): unknown };
    _lmLifeStartAt?: number;
    Date: typeof Date | { now(): number };
}
/* the unit chosen that waits to take the focus (lmMbPendingUnit); 'none' in a file without it */
const pendOf = (c: SwapCtx): SwapUnit | null | 'none' => (typeof c.lmMbPendingUnit === 'function' ? c.lmMbPendingUnit() : 'none');
const check = (name: string, ok: unknown, info?: unknown): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + String(info) + ']'));
    if (!ok) failed++;
};

/* LMEvents and (when present) lmSetMbUnit: from the LMEvents comment up to the version line */
const a = v4.indexOf('/* LMEvents: hooks'), b = v4.indexOf('window.OgVer', a);
const spectMethods = ['    terminate(reason, why) {', '    _lmFocusWithOwnCells() {', '    _lmReadyFocusDue() {', '    _lmScheduleReadyFocus() {', '    beforecalculation() {', '    _lmUnitSync(why) {', '    _lmFocusTo(target, why) {', '    _lmAutoRespOff() {'].map((m) => block(sp, m));
const appMethods = ['        multiboxchange() {', '        multiboxback() {', '        _lmMbStep(dir) {', '        mbSelectAdjacent(dir) {', '        mbSelectPlayer(slot) {', '        _lmMbFocus(sp) {'].map((m) => block(v4, m)).filter((x): x is string => Boolean(x));
if (a < 0 || b < 0 || spectMethods.some((m) => !m) || appMethods.length < 5) { console.log('FAIL code not found'); process.exit(1); }

function env(o?: { focus?: number | null; mainAlive?: boolean; units?: number; slots?: boolean }) {
    o = o || {};
    const ctx = { console, toastr: {}, Date, menuShown: 0 } as unknown as SwapCtx;
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(sourcePaths.NET_TICK_PER_ENTRY + v4.slice(a, b), ctx);
    vm.runInContext('window.Unit = class Unit { constructor(n) { this.number = n; this.player = true; this.active = true; this.cells = 0; this.respawns = 0; this.socket = {}; }\n' +
        'getOwnPlayerCells() { return new Array(this.cells); }\ncalculatePlayerMassAndPosition() { }\nrespawn() { this.respawns++; }\n' +
        spectMethods.join('\n') + '\n}\n' +
        'var application = window.application = { hideMenu() { }, showMenu() { window.menuShown++; }, _lmClearSpawnDispatch() { legendmod._lmLastSpawnDispatch = null; }, cacheCustomSkin() { }, mbSlots: [0, 1, 2], selectedOldProfile: 0,\n' +
        appMethods.join(',\n') + '};\n' +
        'var legendmod = window.legendmod = { play: true, multiBoxPlayerExists: true }, LM = legendmod;\n' +
        'var profiles = [], ogarcopythelb = {}; function play() { legendmod.play = true; }', ctx);
    ctx.legendmod.play = o.mainAlive !== false;
    ctx.spects.length = 0;
    for (let n = 1; n <= (o.units || 2); n++) {
        const u = new ctx.Unit(n);
        /* o.slots: each unit in a player slot, as addBox makes them (slot = number + 1) */
        if (o.slots) { const r = ctx.lmMbPlayers.reserve(); u.slotId = r.slotId; u.slotEpoch = r.slotEpoch; ctx.lmMbPlayers.attach(u); }
        ctx.spects.push(u);
    }
    ctx.multiboxPlayerEnabled = o.focus || null;
    const got: string[] = [];
    ctx.LMEvents.on('multiboxSwap', (d) => got.push(d.unit + '<' + d.previous));
    return { ctx, got, unit: (n: number): SwapUnit => ctx.spects[n - 1] };
}

groups.at('focus');
/* a focused unit dies while the main player lives: the focus goes back to the main player */
if (groups.on()) {
    const e = env({ focus: 2, mainAlive: true });
    e.unit(2).terminate();
    check('focused unit dies, main alive: one event back to the main player', e.got.join() === '0<2' && !e.ctx.multiboxPlayerEnabled, e.got.join() + ' focus=' + e.ctx.multiboxPlayerEnabled);
}

/* #311: the real terminate owner invokes the optional cue only for a confirmed death, once per life. */
if (groups.on()) {
    const e = env({ focus: 1, mainAlive: false });
    const heard: string[] = [];
    Object.assign(e.ctx.application, { _lmPlayGameOverCue(n: number) { heard.push(n + ":" + e.unit(n).active); } });
    e.unit(1).terminate("death"); e.unit(1).terminate("death");
    e.unit(2).terminate("death"); e.unit(2).terminate("death");
    const onceEach = heard.join() === "1:false,2:false";
    e.unit(1).active = true; e.unit(1).terminate("disconnect");
    e.unit(2).active = true; e.unit(2).terminate("removed");
    check("#311 unit death cue producer: dead state first, one call per confirmed life, no disconnect/removal cue", onceEach && heard.join() === "1:false,2:false", heard.join());
}

/* #253 ROOT-A02-08: the read-time focus repair (lmMbFocusCheck) is counted (lmCounters mbFocusRepairs) */
if (groups.on()) {
    const e = env({ focus: 2, mainAlive: true });
    const inc: string[] = [];
    (e.ctx as unknown as { lmCounters: { inc(n: string): void } }).lmCounters = { inc: (n: string) => { inc.push(n); } };
    e.ctx.spects.splice(1, 1); /* unit 2 gone without a transition */
    vm.runInContext('lmMbFocused(); lmMbFocused();', e.ctx);
    check('#253 ROOT-A02-08: a focus left on a unit gone is moved on once and counted once (' + inc.join() + ')',
        inc.join() === 'mbFocusRepairs' && !e.ctx.multiboxPlayerEnabled, inc.join() + ' focus=' + e.ctx.multiboxPlayerEnabled);
}

/* #240 (owner 2026-12-14): the slots follow the profile count (15 profiles = P1-P15) up to 54; the live
 * players stay limited by "Maximum Multibox players" (lmMbCapacity, clamped to the slot count); the registry
 * holds 14 units in slots 2-15 and a slot is only a place (a profile alone reserves or opens nothing) */
if (groups.on()) {
    const e = env({ units: 0 });
    const c = e.ctx as unknown as { profiles: unknown[]; defaultmapsettings?: Record<string, unknown>; lmMbSlotCount(): number; lmMbCapacity(): number; LM_MB_MAX_PLAYERS: number };
    const run = (s: string): unknown => vm.runInContext(s, e.ctx);
    run('for (var i = 0; i < 15; i++) profiles.push({}); var defaultmapsettings = window.defaultmapsettings = { multiboxAmount: 10, profileNumber: 15 };');
    const slots15 = c.lmMbSlotCount(), cap10 = c.lmMbCapacity();
    run('defaultmapsettings.multiboxAmount = 54;');
    const cap15 = c.lmMbCapacity();
    run('profiles.length = 3;');
    const slots3 = c.lmMbSlotCount(), cap3 = c.lmMbCapacity();
    run('profiles.length = 0; for (var i = 0; i < 60; i++) profiles.push({});');
    const slotsMax = c.lmMbSlotCount();
    run('profiles.length = 15;');
    const before = run('lmMbPlayers.ordered.length') as number;
    const got: number[] = [];
    for (let n = 1; n <= 14; n++) {
        const u = new e.ctx.Unit(n + 1);
        const r = e.ctx.lmMbPlayers.reserve();
        if (!r) break;
        u.slotId = r.slotId; u.slotEpoch = r.slotEpoch;
        e.ctx.lmMbPlayers.attach(u);
        if (run('lmMbPlayers.slots[' + u.slotId + ']') === u) { got.push(u.slotId as number); e.ctx.spects.push(u); }
    }
    const inv = run('typeof lmMbPlayers.checkInvariants === "function" ? lmMbPlayers.checkInvariants() : null');
    check('#240 slots follow the profile count (15 profiles: 15, 3: 3, 60: 54), live players limited by Maximum Multibox players (10 of 15, 54 > 15 profiles: 15, 3 profiles: 3); nothing reserved by profiles alone; 14 units in slots 2-15',
        slots15 === 15 && cap10 === 10 && cap15 === 15 && slots3 === 3 && cap3 === 3 && slotsMax === c.LM_MB_MAX_PLAYERS && c.LM_MB_MAX_PLAYERS === 54 && before === 0 &&
        got.join() === '2,3,4,5,6,7,8,9,10,11,12,13,14,15' && (inv === null || inv === 0),
        JSON.stringify({ slots15, cap10, cap15, slots3, cap3, slotsMax, before, got, inv }));
}
/* #253 A2-V03: unit slots (mb-players.js lmMbPlayers reserve / attach, lmMbRemoveUnit): two units added in their
 * slots and removed, 3 times: each removal frees its slot (the same slots 2 and 3 again), leaves spects, the focus
 * and the multibox flag; the registry keeps nothing of a removed unit */
if (groups.on()) {
    const e = env();
    const run = (s: string): unknown => vm.runInContext(s, e.ctx);
    e.ctx.spects.length = 0;
    run('lmMbSyncExists()');
    const at = (): string => run('[lmMbPlayers.ordered.length, lmMbPlayers.slots.filter(Boolean).length, spects.length, multiboxPlayerEnabled || 0, legendmod.multiBoxPlayerExists === true, ' +
        'typeof lmMbPlayers.checkInvariants === "function" ? lmMbPlayers.checkInvariants() : 0].join()') as string;
    const base = at(), seen: string[] = [];
    for (let i = 0; i < 3; i++) {
        const us: SwapUnit[] = [], slots: number[] = [];
        for (let n = 2; n <= 3; n++) {
            const u = new e.ctx.Unit(n), r = e.ctx.lmMbPlayers.reserve();
            if (!r) break;
            u.slotId = r.slotId; u.slotEpoch = r.slotEpoch;
            e.ctx.lmMbPlayers.attach(u);
            e.ctx.spects.push(u);
            us.push(u); slots.push(r.slotId as number);
        }
        run('lmMbSyncExists()');
        e.ctx.multiboxPlayerEnabled = 2;
        /* the registry only (no invariants: these units skip addBox's lifecycle states) */
        const added = at().split(',').slice(0, 5).join();
        for (const u of us) e.ctx.lmMbRemoveUnit(u, 'removed');
        run('lmMbSyncExists()');
        seen.push(slots.join(' ') + ' ' + added + ' > ' + at());
    }
    check('#253 A2-V03 multibox unit slots lifecycle (lmMbPlayers reserve / attach, lmMbRemoveUnit): 3 add / remove cycles of two units: slots 2 and 3 freed and taken again, spects, focus and the multibox flag back (' + base + ')',
        seen.every((s) => s === '2 3 2,2,2,2,true > ' + base) && base === '0,0,0,0,false,0', JSON.stringify({ base, seen }));
}
/* main player dead: the focus goes to the next living unit, in one event */
if (groups.on()) {
    const e = env({ focus: 1, mainAlive: false });
    e.unit(1).terminate();
    check('focused unit dies, main dead: one event to the next living unit', e.got.join() === '2<1' && e.ctx.multiboxPlayerEnabled === 2, e.got.join() + ' focus=' + e.ctx.multiboxPlayerEnabled);
}
/* a Full Map tile / in-game spectator (player false) is never a surviving unit: with the main player
 * dead, the only unit dying (focused, or found without cells) leaves the focus on the main player and
 * opens the menu, even with a spectator flagged active in spects before it */
for (const how of ['terminate', 'beforecalculation'] as const) {
    const e = env({ focus: 16, mainAlive: false });
    const tile = new e.ctx.Unit(1); tile.player = false; tile.tile = 0;
    const unit = new e.ctx.Unit(16);
    e.ctx.spects.length = 0;
    e.ctx.spects.push(tile, unit);
    if (how === 'terminate') unit.terminate();
    else { unit.active = false; unit.beforecalculation(); }
    check('only unit (16, after tile 1) dies via ' + how + ', main dead: focus back to the main player, never the tile' + (how === 'terminate' ? ', menu shown' : ''),
        e.got.join() === '0<16' && !e.ctx.multiboxPlayerEnabled && (how !== 'terminate' || e.ctx.menuShown === 1), e.got.join() + ' menu=' + e.ctx.menuShown);
}
/* a unit without the focus dies: nothing changes, no event */
if (groups.on()) {
    const e = env({ focus: 2, mainAlive: true });
    e.unit(1).terminate();
    check('unit without the focus dies: no event', e.got.length === 0 && e.ctx.multiboxPlayerEnabled === 2, e.got.join());
}
/* "Auto-switch focus after death" on, three players: the focused unit dies while the main player
 * and the other unit live: the next living player after it in slot order (the other unit), in one
 * event; it used to be the main player whenever that one played */
if (groups.on()) {
    const e = env({ focus: 1, mainAlive: true, units: 2, slots: true });
    e.unit(1).terminate();
    check('three players, focused P2 dies, P1 and P3 alive: one event to P3 (next in slot order, not P1 first)', e.got.join() === '2<1' && e.ctx.multiboxPlayerEnabled === 2,
        e.got.join() + ' focus=' + e.ctx.multiboxPlayerEnabled);
}
/* "Auto-switch focus after death" off: the death alone moves nothing (no event), also over the
 * next updates without own cells; a lost socket still hands the focus on */
if (groups.on()) {
    const e = env({ focus: 1, mainAlive: true, units: 2, slots: true });
    e.ctx.defaultmapsettings = { mbSwitchAfterDeath: false };
    e.unit(1).socket = {};
    e.unit(1).terminate();
    e.unit(1).cells = 0;
    e.unit(1).beforecalculation(); e.unit(1).beforecalculation();
    check('switch after death off: the focused unit dies, others alive: no event, it keeps the focus', e.got.length === 0 && e.ctx.multiboxPlayerEnabled === 1, e.got.join());
    e.unit(1).active = true;
    e.unit(1).terminate('disconnect');
    check('    ... its socket drops then: the focus goes on to a living player (P1), one event', e.got.join() === '0<1' && !e.ctx.multiboxPlayerEnabled, e.got.join());
}
/* focused unit lost its cells (beforecalculation) while the main is dead: next living unit */
if (groups.on()) {
    const e = env({ focus: 1, mainAlive: false });
    e.unit(1).cells = 0;
    e.unit(1).beforecalculation();
    check('focused unit without cells hands the focus on: one event', e.got.join() === '2<1', e.got.join());
}
/* first spawn of a unit: it takes the focus */
if (groups.on()) {
    const e = env({ focus: null, mainAlive: true });
    e.unit(2).cells = 3;
    e.unit(2).beforecalculation();
    check('first spawn of a unit takes the focus: one event', e.got.join() === '2<0' && e.ctx.multiboxPlayerEnabled === 2, e.got.join());
    e.unit(2).openSecond = false;
    e.unit(2).beforecalculation();
    check('spawn of the already focused unit: no second event', e.got.length === 1, e.got.join());
}
/* the first spawn waits for the unit's place on the map (spect.js _lmSpawnHold, up to 3 s; a
 * stand-in here): the switch key (the phone P1/P2 indicator) pressed meanwhile is not undone when
 * it goes through; the indicator ended on P2 while P1 was controlled */
if (groups.on()) {
    const held = (u: SwapUnit): void => { u.cells = 3; u._lmHeld = true; u._lmSpawnHold = function () { return !!this._lmHeld; }; u.beforecalculation(); };
    const go = (u: SwapUnit): void => { u._lmHeld = false; u.beforecalculation(); };
    let e = env({ focus: null, mainAlive: true, units: 1, slots: true });
    held(e.unit(1));
    check('first spawn held: no event, P1 controlled', e.got.length === 0 && !e.ctx.multiboxPlayerEnabled, e.got.join());
    go(e.unit(1));
    check('    ... no choice meanwhile: the unit takes the focus when it goes through, one event', e.got.join() === '1<0' && e.ctx.multiboxPlayerEnabled === 1, e.got.join());
    e = env({ focus: null, mainAlive: true, units: 1, slots: true });
    held(e.unit(1));
    e.ctx.application.multiboxchange(); e.ctx.application.multiboxchange();
    go(e.unit(1));
    check('switch key P2 then P1 while the first spawn is held: P1 stays controlled, no event after the last switch', e.got.join() === '1<0,0<1' && !e.ctx.multiboxPlayerEnabled &&
        e.ctx.lmMbPlayers.activeSlot === 1, e.got.join() + ' focus=' + e.ctx.multiboxPlayerEnabled);
    e = env({ focus: null, mainAlive: true, units: 1, slots: true });
    held(e.unit(1));
    e.ctx.application.multiboxchange();
    go(e.unit(1));
    check('switch key to P2 while its first spawn is held: P2 controlled, no second event at the spawn', e.got.join() === '1<0' && e.ctx.multiboxPlayerEnabled === 1, e.got.join());
}
/* swap / back hotkeys: one event each */
if (groups.on()) {
    const e = env({ focus: null, mainAlive: true, units: 2 });
    e.ctx.application.multiboxchange();
    e.ctx.application.multiboxchange();
    e.ctx.application.multiboxchange();
    check('swap hotkey: one event per swap (0 -> 1 -> 2 -> 0)', e.got.join() === '1<0,2<1,0<2', e.got.join());
    e.got.length = 0;
    e.ctx.application.multiboxback();
    check('back hotkey: one event', e.got.join() === '2<0', e.got.join());
}
/* "Inactive players" (mbInactive, lmMbInactiveMode) around the swap hotkey: the player the key
 * leaves runs on toward where its cursor was (Keep moving, the shipped choice), goes to the point it
 * last aimed at and stays there (Move to last target) or holds where it is (Stay still), for the
 * main player (LM.sendPosition) and a unit (spect.js sendCursor) alike */
if (groups.on()) {
    const head = '        sendPosition(cell, target2, specialcommand, periodic, forAction) {';
    const st = v4.indexOf(head);
    const mm = st < 0 ? null : /\n        [A-Za-z_$][\w$]*\([^)]*\) \{\n/.exec(v4.slice(st + head.length));
    const sendPos = mm ? v4.slice(st, st + head.length + mm.index).trim().replace(/,\s*$/, '') : null;
    const cursorM = block(sp, '    sendCursor() {'), rule = [testHelpers.actionPolicySource(), block(v4, 'function lmMbInactiveMoves() {'), block(v4, 'function lmMbInactiveMode() {'), block(v4, 'function lmAimBackpressure(socket) {')];
    /* the unit's real aim (_lmAimSend, _lmKeepAim, _lmAimTarget): Keep moving runs on by the aim it sent */
    const aimM = ['    _lmAimSend() {', '    _lmAimLined() {', '    _lmAimHeld() {', '    _lmKeepAim(rx, ry) {', '    _lmCentreOk() {', '    _lmAimTarget() {', '    _lmAimPtOk() {'].map((m) => block(sp, m));
    if (!sendPos || !cursorM || rule.some((m) => !m) || aimM.some((m) => !m)) check('sendPosition / sendCursor / _lmAimSend / lmMbInactiveMoves / lmMbInactiveMode / lmAimBackpressure found', false);
    else {
        /* P1 (legendmod) and one unit (P2) with the real send code; the tick of P2's cursor loop is
         * c.tick() after u.sendCursor() */
        const mk = (choice: string | undefined) => {
            const e = env({ focus: null, mainAlive: true, units: 1 }), c = e.ctx, sent: string[] = [];
            c.defaultmapsettings = choice === undefined ? {} : { mbInactive: choice };
            c.sent = sent;
            c['setInterval'] = (f: () => void) => { c.tick = f; return 1; };
            c['clearInterval'] = () => { };
            vm.runInContext(rule.join('\n') + '\nObject.assign(legendmod, { ' + sendPos + ',\n' +
                ' isSocketOpen() { return true; }, connectionOpened: true, _lmConnIs() { return true; }, clientKey: 1, integrity: false, vector: [[0, 0]], vnr: 0, serverType: "garix", pause: false,\n' +
                ' createView(n) { return new DataView(new ArrayBuffer(n)); }, sendBuffer(v) { sent.push("P1 " + v.getInt32(3, true) + "," + v.getInt32(7, true)); return true; },\n' +
                ' playerX: 1000, playerY: 1000, viewXTrue: 1000, viewYTrue: 1000, cursorX: 4000, cursorY: 1000, distX: 0, distY: 0 });\n' +
                'window.userBots = {};\n' +
                'var _lmC = (class { ' + cursorM + '\n' + aimM.join('\n') + ' }).prototype; Unit.prototype.sendCursor = _lmC.sendCursor;\n' +
                'Unit.prototype._lmAimSend = _lmC._lmAimSend; Unit.prototype._lmAimLined = _lmC._lmAimLined; Unit.prototype._lmAimHeld = _lmC._lmAimHeld; Unit.prototype._lmKeepAim = _lmC._lmKeepAim; Unit.prototype._lmAimTarget = _lmC._lmAimTarget; Unit.prototype._lmCentreOk = _lmC._lmCentreOk; Unit.prototype._lmAimPtOk = _lmC._lmAimPtOk;\n' +
                ' legendmod.translateX = function (x) { return 10000 - x; }; legendmod.translateY = function (y) { return 10000 - y; };\n' +
                'Object.assign(Unit.prototype, { convertX(x) { return x; }, convertY(y) { return y; }, rawToWorldX(x) { return x; }, rawToWorldY(y) { return y; },\n' +
                ' worldToRawX(x) { return x; }, worldToRawY(y) { return y; }, sendPosition(x, y) { sent.push("P2 " + Math.round(x) + "," + Math.round(y)); return true; } });', c);
            const u = e.unit(1);
            u.playerX = 2000; u.playerY = 2000;
            return { e, c, sent, u };
        };
        const run = (choice: string | undefined, straight?: boolean): string[] => {
            const { e, c, sent, u } = mk(choice), tick = (): void => c.tick!();
            /* P1 controlled: its offset to the cursor (+3000, 0); P2 controlled: its own (+500, +300) */
            c.legendmod.distX = 3000; c.legendmod.distY = 0;
            u.sendCursor();
            c.application.multiboxchange();
            c.legendmod.cursorX = 2500; c.legendmod.cursorY = 2300;
            /* straight: P2 steered with Limit position (down-right of it: +50000, +50000) */
            c.followStraight = !!straight;
            sent.length = 0;
            tick();
            const p2 = sent.join();
            sent.length = 0;
            c.legendmod.sendPosition();
            const main = sent.join();
            c.application.multiboxchange();
            sent.length = 0;
            tick();
            return [main, sent.join(), e.got.join(), p2];
        };
        const mv = run('move'), stt = run('stay'), def = run(undefined), ls = run('move', true);
        /* 115 P07: the role timing on (a recording clientProfiler.net) changes no byte, return or aim
         * state of the real sends (Garix and agar.io P1, the controlled unit); the committed-aim
         * outcomes: Garix, agar.io and the unit each say whether it was queued (1; #125 NET-03: Garix was
         * unverified, 2) */
        {
            const diff = (on: boolean, throwing = false): string[] => {
                const { c, sent } = mk('move'), aims: string[] = [], lm = c.legendmod;
                if (throwing) {
                    c['clientProfiler'] = { netOn: true, net: {
                        tick: () => { throw new Error('diag tick'); },
                        sent: () => { throw new Error('diag sent'); },
                        aim: () => { throw new Error('diag aim'); }
                    } };
                } else if (on) {
                    c['clientProfiler'] = { netOn: true, net: { tick: () => 0, sent: () => { }, aim: (s: { number?: number }, o: number) => { aims.push((s.number ? 'P' + (s.number + 1) : 'P1') + ':' + o); } } };
                }
                const u = c.spects[0];
                u.sendCursor(); c.tick!(); lm.sendPosition();
                lm.serverType = 'agario'; lm.protocolKey = 0;
                lm.sendMessage = (v: DataView): boolean => { sent.push('P1A ' + v.getInt32(1, true) + ',' + v.getInt32(5, true)); return true; };
                lm.sendPosition(); lm.cursorX = 4100; lm.sendPosition();
                c.application.multiboxchange(); c.tick!();
                return [sent.join(), JSON.stringify([lm.distX, lm.distY, lm._lmAimPt || null]), aims.join()];
            };
            const off = diff(false), on = diff(true), bad = diff(true, true);
            check('115 P07: diagnostics on: the same sends and aim state as off (' + on[0] + '); aim outcomes ' + on[2], off[0] === on[0] && off[1] === on[1] && on[2] === 'P1:1,P1:1,P1:1,P2:1' && !off[2], off.join(' | '));
            check('#309 B-DIAG-05: throwing net.tick/sent/aim preserves exact P1 and P2 sends and aim state', off[0] === bad[0] && off[1] === bad[1], bad.join(' | '));
        }
        check('Keep moving: after the swap to P2, P1 runs on toward its cursor point (+3000, 0)', mv[0] === 'P1 4000,1000' && mv[2] === '1<0,0<1', mv.join(' | '));
        check('Keep moving: after the swap back, P2 runs on by its offset (+500, +300)', mv[1] === 'P2 2500,2300', mv[1]);
        check('Stay still: after the swap to P2, P1 holds at its centre', stt[0] === 'P1 1000,1000', stt[0]);
        check('Stay still: after the swap back, P2 holds at its centre', stt[1] === 'P2 2000,2000', stt[1]);
        check('no saved choice: Keep moving (the shipped behaviour)', def[0] === mv[0] && def[1] === mv[1], def.join(' | '));
        check('Keep moving: P2 steered with Limit position runs on along the line it sent after the swap back (52000,52000), not toward the cursor (2500,2300)',
            ls[3] === 'P2 52000,52000' && ls[1] === 'P2 52000,52000' && ls[0] === mv[0], ls.join(' | '));
        /* Move to last target: each player goes to the point of its own last aim while it was
         * controlled and stays there (the same point while its centre, the camera, Rotate Map or the
         * other player's mouse move); none yet, Pause or a new life: it holds on its centre */
        {
            const { c, sent, u } = mk('target'), out = (f: () => void): string => { sent.length = 0; f(); return sent.join(); };
            const lm = c.legendmod, tick = (): void => c.tick!();
            u.sendCursor();
            check('Move to last target: a unit never controlled (no point yet) holds on its centre', out(tick) === 'P2 2000,2000', sent.join());
            /* P1 controlled: its aim (4000, 1000) goes out and is its point */
            check('Move to last target: P1 controlled follows the cursor', out(() => lm.sendPosition()) === 'P1 4000,1000', sent.join());
            c.application.multiboxchange();
            lm.cursorX = 2500; lm.cursorY = 2300;
            check('Move to last target: P2 controlled follows the cursor', out(tick) === 'P2 2500,2300', sent.join());
            lm.cursorX = 3100; lm.cursorY = 2800;
            check('    ... its last aim (3100, 2800) goes out', out(tick) === 'P2 3100,2800', sent.join());
            check('Move to last target: P1 inactive goes to its own point (4000, 1000), not the cursor of P2', out(() => lm.sendPosition()) === 'P1 4000,1000', sent.join());
            lm.viewXTrue = 1700; lm.viewYTrue = 1400;
            check('    ... the same point when its centre / the camera moves (Keep moving would follow the centre: 4700,1400)', out(() => lm.sendPosition()) === 'P1 4000,1000', sent.join());
            lm.vector = [[0, 0], [1, 1]]; lm.vnr = 1;
            check('    ... the same point with Rotate Map on (raw server space)', out(() => lm.sendPosition()) === 'P1 4000,1000', sent.join());
            lm.vector = [[0, 0]]; lm.vnr = 0;
            lm.pause = true;
            check('    ... Pause: it holds at its view centre', out(() => lm.sendPosition()) === 'P1 1700,1400', sent.join());
            lm.pause = false;
            c.defaultmapsettings!['mbInactive'] = 'move'; lm.distX = 3000; lm.distY = 0;
            const mvP1 = out(() => lm.sendPosition());
            c.defaultmapsettings!['mbInactive'] = 'stay';
            const stP1 = out(() => lm.sendPosition());
            c.defaultmapsettings!['mbInactive'] = 'target';
            check('    ... Keep moving and Stay still unchanged next to it (4700,1400 / 1700,1400)', mvP1 === 'P1 4700,1400' && stP1 === 'P1 1700,1400', mvP1 + ' ' + stP1);
            /* back to P1: P2 goes to its last point */
            c.application.multiboxchange();
            check('Move to last target: P2 inactive goes to its last aim (3100, 2800)', out(tick) === 'P2 3100,2800', sent.join());
            u.playerX = 2900; u.playerY = 2600;
            check('    ... the same point while its centre moves (Keep moving would run on by the offset)', out(tick) === 'P2 3100,2800', sent.join());
            lm.cursorX = 9000; lm.cursorY = 9000;
            out(() => lm.sendPosition());
            check('    ... the mouse moving P1 does not move it', out(tick) === 'P2 3100,2800', sent.join());
            lm.pause = true;
            check('    ... Pause: it holds on its centre', out(tick) === 'P2 2900,2600', sent.join());
            lm.pause = false;
            c.defaultmapsettings!['mbInactive'] = 'move';
            const mvP2 = out(tick);
            c.defaultmapsettings!['mbInactive'] = 'stay';
            const stP2 = out(tick);
            c.defaultmapsettings!['mbInactive'] = 'target';
            check('    ... Keep moving (its offset 1100,800 from the moved centre) and Stay still unchanged next to it', mvP2 === 'P2 4000,3400' && stP2 === 'P2 2900,2600', mvP2 + ' ' + stP2);
            /* a new life (respawn) of P2: the point of the last one is never sent */
            u._lmLife = 5; u._lmCentreLife = 5;
            check('Move to last target: after a respawn (new life) P2 holds on its centre, not the old point', out(tick) === 'P2 2900,2600', sent.join());
            u._lmLife = undefined; u._lmCentreLife = undefined;
            check('    ... (the same life again: the point; only the life tag decides)', out(tick) === 'P2 3100,2800', sent.join());
            u.connectionGeneration = 7;
            check('    ... another socket (connectionGeneration): it holds', out(tick) === 'P2 2900,2600', sent.join());
            u.connectionGeneration = undefined;
            /* P1 inactive again (focus on P2): a new life or connection drops its point too */
            c.application.multiboxchange();
            lm._lmLife = 3;
            check('Move to last target: P1 after a respawn (new life) holds at its view centre', out(() => lm.sendPosition()) === 'P1 1700,1400', sent.join());
            lm._lmLife = undefined; lm._connectSeq = 4;
            check('    ... P1 after a reconnect / server change (_connectSeq) holds too', out(() => lm.sendPosition()) === 'P1 1700,1400', sent.join());
            lm._connectSeq = undefined;
            check('    ... (the same life and connection: its point, the aim of its last turn)', out(() => lm.sendPosition()) === 'P1 9000,9000', sent.join());
            /* focus on P2 (above) and away again with no aim of its own (Pause all the time): its old point is dropped */
            check('Move to last target: the focus coming to P2 drops its point (lmSetMbUnit)', u._lmAimPt === null, String(u._lmAimPt));
            lm.pause = true; tick(); lm.pause = false;
            c.application.multiboxchange();
            check('    ... away again without an aim of that turn: P2 holds on its centre', out(tick) === 'P2 2900,2600', sent.join());
            check('    ... P1, back in control, has no point until its first aim', lm._lmAimPt === null, JSON.stringify(lm._lmAimPt));
            out(() => lm.sendPosition());
            check('    ... and P1 took its point again from its own aim', lm._lmAimPt && lm._lmAimPt.x === 9000 && lm._lmAimPt.y === 9000, JSON.stringify(lm._lmAimPt));
        }
        /* #76: official main path (serverType "agario") commits _lmAimPt / distX / _lmLastCursor* ONLY
         * when sendMessage(view) === true; a failed send never becomes the inactive target and never
         * triggers 35 ms periodic suppression for that unsent point */
        {
            const { c, sent } = mk('target'), lm = c.legendmod;
            const outPkt = (periodic: boolean): string => { sent.length = 0; lm.sendPosition(undefined, undefined, undefined, periodic); return sent.join(); };
            let sendResult = true;
            lm.serverType = 'agario'; lm.integrity = true; lm.protocolKey = 0; lm.clientKey = 1;
            lm.sendMessage = (v: DataView) => { sent.push('P1 ' + v.getInt32(1, true) + ',' + v.getInt32(5, true)); return sendResult; };
            lm.cursorX = 4000; lm.cursorY = 1000;
            const okA = outPkt(true);
            sendResult = false;
            lm.cursorX = 6500; lm.cursorY = 2200;
            const failDirect = outPkt(false), failPeriodic = outPkt(true);
            const ptAfterFail = lm._lmAimPt && [lm._lmAimPt.x, lm._lmAimPt.y].join(), dxAfterFail = lm.distX;
            c.application.multiboxchange();
            sendResult = true;
            const inactAfterFail = outPkt(false);
            c.application.multiboxchange();
            const retryB = outPkt(true);
            c.application.multiboxchange();
            const inactAfterB = outPkt(false);
            check('#76 official P1: failed send (false) neither retains B nor poisons distX/35ms retry; inactive sends A, then after B succeeds sends B',
                okA === 'P1 4000,1000' && failDirect === 'P1 6500,2200' && failPeriodic === 'P1 6500,2200' &&
                ptAfterFail === '4000,1000' && dxAfterFail === 3000 &&
                inactAfterFail === 'P1 4000,1000' && retryB === 'P1 6500,2200' && inactAfterB === 'P1 6500,2200',
                JSON.stringify({ okA, failDirect, failPeriodic, ptAfterFail, dxAfterFail, inactAfterFail, retryB, inactAfterB }));
        }
        /* #125 NET-03: Sigmally, Senpa and Garix (lmSendViewBytes, the real sendBuffer) commit the aim
         * (_lmLastCursor*, _lmAimPt, distX) only when it was queued: a closed socket or a send that
         * throws commits nothing, and the 35 ms periodic skip never holds back the aim that did not go */
        {
            const { c } = mk('target');
            const lm = c.legendmod as unknown as {
                serverType: string; sigOpcodeMap: Uint8Array; garixTabID1: number; cursorX: number; cursorY: number; distX: number; distY: number;
                _lmLastCursorX: number | undefined; _lmLastCursorY: number | undefined; _lmLastCursorAt: number; _lmAimPt: { x: number; y: number } | null;
                socket: { readyState: number; OPEN: number; send(b: ArrayBuffer): void };
                sendPosition(a?: unknown, b?: unknown, c?: unknown, d?: unknown): void;
            };
            const svb = block(v4, 'function lmSendViewBytes(socket, data) {'), sbuf = block(v4, '        sendBuffer(data) {');
            if (!svb || !sbuf) check('#125 NET-03: lmSendViewBytes / sendBuffer found', false);
            else {
                vm.runInContext(svb + '\nObject.assign(legendmod, {' + sbuf + ', isSocketOpen() { return !!this.socket && this.socket.readyState === this.socket.OPEN; } });', c);
                const wire: number[] = [];
                let fail = '';
                lm.socket = { readyState: 1, OPEN: 1, send(b: ArrayBuffer) { if (fail === 'throw') throw new Error('tx'); wire.push(b.byteLength); } };
                lm.sigOpcodeMap = new Uint8Array(256); lm.garixTabID1 = 7;
                const bad: string[] = [];
                for (const type of ['sigmally', 'senpa', 'garix']) {
                    lm.serverType = type; lm._lmLastCursorX = lm._lmLastCursorY = undefined; lm._lmLastCursorAt = 0; lm._lmAimPt = null; lm.distX = 11; lm.distY = 12;
                    lm.cursorX = 4000; lm.cursorY = 1000;
                    const keep = (): string => [lm._lmLastCursorAt, lm._lmAimPt ? 'pt' : 'none', lm.distX, lm.distY].join();
                    for (const how of ['throw', 'closed']) {
                        wire.length = 0; fail = how; lm.socket.readyState = how === 'closed' ? 3 : 1;
                        lm.sendPosition(undefined, undefined, undefined, true);
                        if (wire.length !== 0 || keep() !== '0,none,11,12') bad.push(type + ' ' + how + ': ' + wire.length + ' ' + keep());
                    }
                    wire.length = 0; fail = ''; lm.socket.readyState = 1;
                    lm.sendPosition(undefined, undefined, undefined, true);
                    const pt = lm._lmAimPt as { x: number; y: number } | null;
                    if (wire.length !== 1 || lm._lmLastCursorX !== 4000 || !(lm._lmLastCursorAt > 0) || !pt || pt.x !== 4000 || pt.y !== 1000) bad.push(type + ' ok: ' + wire.length + ' ' + keep());
                    /* the same aim on the next tick within 35 ms: the periodic skip (it did go out) */
                    lm.sendPosition(undefined, undefined, undefined, true);
                    if (wire.length !== 1) bad.push(type + ' dedup: ' + wire.length);
                }
                check('#125 NET-03: Sigmally / Senpa / Garix aim commits only when queued (closed or throwing socket: no last aim, point or offset; a queued one is skipped for 35 ms)', bad.length === 0, bad.join('; '));
            }
        }
        /* #125 NET-01: a socket whose browser send buffer holds 16 KiB or more: the periodic aim of P1 and
         * a unit's cursor loop send nothing and commit nothing (counted aimDeferred); a direct aim (split,
         * feed) still goes; an unknown bufferedAmount (none, NaN) or one under 16 KiB sends as before; the
         * first tick after the buffer drained sends the aim of then */
        {
            const { c, sent, u } = mk('target');
            const lm = c.legendmod as unknown as { socket: { bufferedAmount?: number } | null; cursorX: number; cursorY: number; _lmLastCursorAt: number; _lmAimPt: unknown; sendPosition(a?: unknown, b?: unknown, cc?: unknown, d?: unknown): void };
            let deferred = 0;
            (c as unknown as { lmCounters: { inc(n: string): void } }).lmCounters = { inc(n: string) { if (n === 'aimDeferred') deferred++; } };
            const out: string[] = [];
            const p1 = (periodic: boolean, q?: number): void => { sent.length = 0; lm.socket = q === undefined ? {} : { bufferedAmount: q }; lm.sendPosition(undefined, undefined, undefined, periodic); out.push(sent.join() || '-'); };
            lm.cursorX = 4000; lm.cursorY = 1000; lm._lmLastCursorAt = 0; lm._lmAimPt = null;
            p1(true, 20000);
            const held = lm._lmLastCursorAt === 0 && lm._lmAimPt === null;
            p1(false, 20000);
            lm.cursorX = 4100; p1(true, 16384);
            lm.cursorX = 4200; p1(true, NaN);
            lm.cursorX = 4300; p1(true);
            lm.cursorX = 4400; p1(true, 16383);
            (u as unknown as { socket: { readyState: number; OPEN: number; bufferedAmount: number } }).socket = { readyState: 1, OPEN: 1, bufferedAmount: 1 << 20 };
            u.sendCursor(); sent.length = 0; c.tick!(); out.push(sent.join() || '-');
            check('#125 NET-01: periodic aim held back at 16 KiB buffered (P1 and a unit), a direct aim goes, unknown / lower sends (' + out.join(' ') + '; deferred ' + deferred + ')',
                held && out.join(' ') === '- P1 4000,1000 - P1 4200,1000 P1 4300,1000 P1 4400,1000 -' && deferred === 3);
        }
        /* #125 NET-02: the inactive main player's unchanged hold goes again only as a 1 s keepalive (the
         * same int32 target, key, connection and life); a changed int32 target, an older one, a new
         * connection or life, or P1 in control send at the 40 ms cadence as before */
        {
            const { c, sent } = mk('stay');
            const lm = c.legendmod as unknown as { viewXTrue: number; _lmLastCursorAt: number; _connectSeq: number; _lmLife: number; sendPosition(a?: unknown, b?: unknown, cc?: unknown, d?: unknown): void };
            const out: string[] = [];
            const tick = (ago: number): void => { lm._lmLastCursorAt = Date.now() - ago; sent.length = 0; lm.sendPosition(undefined, undefined, undefined, true); out.push(sent.join() || '-'); };
            c.application.multiboxchange();
            sent.length = 0; lm.sendPosition(undefined, undefined, undefined, true); out.push(sent.join() || '-');
            tick(100);
            lm.viewXTrue = 1000.5; tick(100);
            tick(1100);
            lm._connectSeq = (lm._connectSeq || 0) + 1; tick(100);
            lm._lmLife = (lm._lmLife || 0) + 1; tick(100);
            lm.viewXTrue = 1001; tick(100);
            c.application.multiboxchange();
            tick(100); tick(100);
            check('#125 NET-02: inactive P1 unchanged hold: 1 s keepalive, changed target / connection / life and P1 in control go at once (' + out.join(' ') + ')',
                out.join(' ') === 'P1 1000,1000 - - P1 1000,1000 P1 1000,1000 P1 1000,1000 P1 1001,1000 P1 4000,1000 P1 4000,1000');
        }
        /* #76: P6 secondary world->raw mirror + Rotate Map, conflicted transform, stale centre,
         * Follow mouse, Crazy split lock ownership (_lmLockBy.to), and Full Map tile never taking target mode */
        {
            const e = env({ focus: null, mainAlive: true, units: 5, slots: true }), c = e.ctx, lm = c.legendmod, sent: string[] = [];
            c.defaultmapsettings = { mbInactive: 'target' };
            c.sent = sent; c['setInterval'] = (f: () => void) => { c.tick = f; return 1; }; c['clearInterval'] = () => { };
            vm.runInContext(rule.join('\n') + '\nwindow.userBots = {};\n' +
                'var _lmC = (class { ' + cursorM + '\n' + aimM.join('\n') + ' }).prototype;\n' +
                'Unit.prototype.sendCursor = _lmC.sendCursor; Unit.prototype._lmAimSend = _lmC._lmAimSend; Unit.prototype._lmAimLined = _lmC._lmAimLined;\n' +
                'Unit.prototype._lmAimHeld = _lmC._lmAimHeld; Unit.prototype._lmKeepAim = _lmC._lmKeepAim;\n' +
                'Unit.prototype._lmAimTarget = _lmC._lmAimTarget; Unit.prototype._lmCentreOk = _lmC._lmCentreOk;\n' +
                'Unit.prototype._lmAimPtOk = _lmC._lmAimPtOk;\n' +
                'Object.assign(Unit.prototype, { convertX(x) { return this.worldToRawX(x); }, convertY(y) { return this.worldToRawY(y); },\n' +
                '  rawToWorldX(rx) { return this.fixX < 0 ? -rx : rx; }, rawToWorldY(ry) { return this.fixY < 0 ? -ry : ry; },\n' +
                '  worldToRawX(wx) { return this.fixX < 0 ? -wx : wx; }, worldToRawY(wy) { return this.fixY < 0 ? -wy : wy; },\n' +
                '  sendPosition(x, y) { sent.push("P" + this.slotId + " " + Math.round(x) + "," + Math.round(y)); return true; } });', c);
            const p6 = e.unit(5); p6.slotId = 6; p6.fixX = -1; p6.fixY = 1; p6.playerX = 2000; p6.playerY = 500;
            const tile = new c.Unit({ number: 99, player: false }); tile.slotId = 'T'; tile.player = false; tile.active = false; tile.playerX = 100; tile.playerY = 200;
            tile._lmAimPt = { x: 888, y: 999, life: 0, gen: 0 };
            c.spects.push(tile); tile.sendCursor(); const tileTick = c.tick!;
            p6.sendCursor(); const p6Tick = c.tick!;
            const outP6 = (): string => { sent.length = 0; p6Tick(); return sent.join(); };
            c.application.mbSelectPlayer(6);
            lm.cursorX = 3200; lm.cursorY = -1400;
            const rawAim = outP6();
            c.application.mbSelectPlayer(1);
            lm.vector = [[0, 0], [1, 1]]; lm.vnr = 1;
            const rotInactive = outP6();
            p6.fixX = 1;
            const unMirrored = outP6();
            p6.fixX = -1;
            let ready = false; p6.transformReady = () => ready;
            const heldUnverified = outP6();
            ready = true;
            c.application.mbSelectPlayer(6);
            ready = false;
            outP6();
            const clearedPt = p6._lmAimPt;
            ready = true;
            lm.cursorX = 3200; lm.cursorY = -1400; outP6();
            c.application.mbSelectPlayer(1);
            c.multiboxFollowMouse = true; lm.cursorX = 4100; lm.cursorY = -900;
            const followOut = outP6();
            c.lockPosition = true; c._lmLockBy = { to: p6 };
            const lockP6Out = outP6();
            c._lmLockBy = { to: e.unit(1) };
            const lockOtherOut = outP6();
            c.lockPosition = false; c._lmLockBy = null; c.multiboxFollowMouse = false;
            p6._lmCentreLife = 999;
            const staleOut = outP6();
            sent.length = 0; tileTick(); const tileOut = sent.join();
            check('#76 secondary P6 mirror/Rotate Map, conflicted transform, Follow mouse, _lmLockBy lock ownership, stale centre & tile guard',
                rawAim === 'P6 -3200,-1400' && rotInactive === 'P6 -3200,-1400' && unMirrored === 'P6 3200,-1400' &&
                heldUnverified === 'P6 -2000,500' && clearedPt === null && followOut === 'P6 -4100,-900' &&
                lockP6Out === '' && lockOtherOut === 'P6 -4100,-900' && staleOut === '' && tileOut === 'PT 100,200',
                JSON.stringify({ rawAim, rotInactive, unMirrored, heldUnverified, clearedPt, followOut, lockP6Out, lockOtherOut, staleOut, tileOut }));
        }
        /* #76 follow-up: real Spect.prototype.sendPosition DataView bytes, Full Map on/off/stall/recovery
         * with mbInactive:'target', and removed-unit cleanup */
        {
            const e = env({ focus: null, mainAlive: true, units: 5, slots: true }), c = e.ctx, lm = c.legendmod;
            c.defaultmapsettings = { mbInactive: 'target' };
            c._now = 10000;
            c.Date = class extends Date { static override now() { return c._now!; } };
            c['setInterval'] = (f: () => void) => { c.tick = f; return 1; }; c['clearInterval'] = () => { };
            const realSendPos = block(sp, '    sendPosition(x, y, hold) {');
            const createV = block(sp, '    createView(value) {');
            vm.runInContext(rule.join('\n') + '\nwindow.userBots = {};\nwindow.__views = [];\n' +
                'var _lmC = (class { ' + cursorM + '\n' + aimM.join('\n') + '\n' + createV + '\n' + realSendPos + ' }).prototype;\n' +
                'Unit.prototype.sendCursor = _lmC.sendCursor; Unit.prototype._lmAimSend = _lmC._lmAimSend; Unit.prototype._lmAimLined = _lmC._lmAimLined;\n' +
                'Unit.prototype._lmAimHeld = _lmC._lmAimHeld; Unit.prototype._lmKeepAim = _lmC._lmKeepAim;\n' +
                'Unit.prototype._lmAimTarget = _lmC._lmAimTarget; Unit.prototype._lmCentreOk = _lmC._lmCentreOk;\n' +
                'Unit.prototype._lmAimPtOk = _lmC._lmAimPtOk;\n' +
                'Unit.prototype.createView = _lmC.createView; Unit.prototype.sendPosition = _lmC.sendPosition;\n' +
                'Object.assign(Unit.prototype, { isSocketOpen() { return !!this.socket && this.socket.readyState === 1; },\n' +
                '  convertX(x) { return this.worldToRawX(x); }, convertY(y) { return this.worldToRawY(y); },\n' +
                '  rawToWorldX(rx) { return this.fixX < 0 ? -rx : rx; }, rawToWorldY(ry) { return this.fixY < 0 ? -ry : ry; },\n' +
                '  worldToRawX(wx) { return this.fixX < 0 ? -wx : wx; }, worldToRawY(wy) { return this.fixY < 0 ? -wy : wy; },\n' +
                '  sendMessage(dv) { window.__views.push({ slot: this.slotId, player: this.player, dv: dv }); return true; } });', c);
            const p6 = e.unit(5);
            Object.assign(p6, {
                slotId: 6, fixX: -1, fixY: 1, playerX: 2000, playerY: 500, connectionOpened: true, integrity: false, protocolKey: 0x01020304,
                socket: { readyState: 1, OPEN: 1 }, _lmPosX: NaN, _lmPosY: NaN, _lmPosK: NaN, _lmPosAt: 0
            });
            const tile = new c.Unit({ number: 99, player: false });
            Object.assign(tile, {
                slotId: 'T', player: false, active: false, playerX: 100, playerY: 200, connectionOpened: true, integrity: false, protocolKey: 0,
                socket: { readyState: 1, OPEN: 1 }, _lmPosX: NaN, _lmPosY: NaN, _lmPosK: NaN, _lmPosAt: 0
            });
            c.spects.push(tile);
            tile.sendCursor(); const tileTick = c.tick!;
            p6.sendCursor(); const p6Tick = c.tick!;
            const stepDv = (fn: () => void) => {
                c.__views!.length = 0; c._now! += 1100; fn();
                return c.__views!.map((v) => ({ slot: v.slot, player: v.player, op: v.dv.getUint8(0), x: v.dv.getInt32(1, true), y: v.dv.getInt32(5, true), k: v.dv.getUint32(9, true), len: v.dv.byteLength }));
            };

            c.application.mbSelectPlayer(6);
            lm.cursorX = 3200; lm.cursorY = -1400;
            const actDv = stepDv(p6Tick);
            c.application.mbSelectPlayer(1);
            c['fullSpectator'] = true;
            const fmOnDv = stepDv(p6Tick);
            tile.playerX = -900; tile.playerY = 700;
            const tileOnDv = stepDv(tileTick);
            tile.socket!.readyState = 3; // tile stalls
            const tileStallDv = stepDv(tileTick);
            tile.socket!.readyState = 1; // tile recovers
            tile.playerX = -450; tile.playerY = 350;
            const tileRecDv = stepDv(tileTick);
            c['fullSpectator'] = false;
            p6.playerX = 4000; p6.playerY = 1200;
            const fmOffDv = stepDv(p6Tick);

            // Hold deduplication on unchanged inactive target within < 1000ms
            c.__views!.length = 0;
            c._now! += 40;
            p6Tick();
            const holdSkipCount = c.__views!.length;

            // Removed unit cleanup: clears active target / closes socket / stops emitting packets
            p6.terminate('remove');
            p6._lmRemoved = true;
            p6.socket!.readyState = 3;
            const afterRemoveDv = stepDv(p6Tick);

            check('#76 real Spect.sendPosition DataView bytes across Full Map on/off/stall/recovery & removed-unit cleanup',
                actDv.length === 1 && actDv[0].op === 16 && actDv[0].len === 13 && actDv[0].x === -3200 && actDv[0].y === -1400 && actDv[0].k === 0x01020304 &&
                fmOnDv.length === 1 && fmOnDv[0].x === -3200 && fmOnDv[0].y === -1400 &&
                tileOnDv.length === 1 && tileOnDv[0].slot === 'T' && tileOnDv[0].x === -900 && tileOnDv[0].y === 700 &&
                tileStallDv.length === 0 &&
                tileRecDv.length === 1 && tileRecDv[0].x === -450 && tileRecDv[0].y === 350 &&
                fmOffDv.length === 1 && fmOffDv[0].x === -3200 && fmOffDv[0].y === -1400 &&
                holdSkipCount === 0 && afterRemoveDv.length === 0,
                JSON.stringify({ actDv, fmOnDv, tileOnDv, tileStallDv, tileRecDv, fmOffDv, holdSkipCount, afterRemoveDv }));
        }
    }
}
/* the event data is the documented one */
if (groups.on()) {
    const e = env({ focus: 2, mainAlive: true });
    let data: SwapEvent | null = null;
    e.ctx.LMEvents.on('multiboxSwap', (d) => { data = d; });
    e.unit(2).terminate();
    check('event data: { unit, previous, slot, previousSlot, context }', data && Object.keys(data).sort().join() === 'context,previous,previousSlot,slot,unit' && (data as SwapEvent).context === 'live', data && JSON.stringify(data));
}
/* slots: the event and lmMbPlayers.activeSlot carry the player slot (P1 the main player); a unit
 * without one is slot 2, as the single unit always was */
if (groups.on()) {
    const e = env({ focus: null, mainAlive: true, units: 3, slots: true });
    const got: string[] = [];
    e.ctx.LMEvents.on('multiboxSwap', (d) => got.push(d.slot + '<' + d.previousSlot));
    e.ctx.application.multiboxchange();
    e.ctx.application.multiboxchange();
    e.ctx.application.multiboxback();
    check('slots: the swap event says slot and previous slot (P1 -> P2 -> P3 -> P2)', got.join() === '2<1,3<2,2<3' && e.ctx.lmMbPlayers.activeSlot === 2, got.join());
    const l = env({ focus: 2, mainAlive: true, units: 2 });
    let d: SwapEvent | null = null;
    l.ctx.LMEvents.on('multiboxSwap', (x) => { d = x; });
    l.ctx.lmSetMbUnit(1);
    check('a unit without a slot is P2, as before', d && (d as SwapEvent).slot === 2 && (d as SwapEvent).unit === 1, d && JSON.stringify(d));
}
/* #118 (owner 2026-12-07): a player confirmed dead on a socket that takes a spawn, as the real flags
 * give it (lmMbPlayers.unitState, never a stub of switchRecoverable): a unit DEAD_IDLE after a life on
 * its open socket, P1 in its lobby on an open socket. P1's Play is counted (play(), the menu button),
 * not taken for a spawn: the spawn comes with LM.play. */
const deadOn = (c: SwapCtx, u: SwapUnit): SwapUnit => {
    u.active = false; u.cells = 0; u.socket = { readyState: 1 }; u.connectionOpened = true; u._lmLife = 1; u._lmDeadIdle = true;
    LCW.put(c.lmMbPlayers, u);
    return u;
};
const p1Lobby = (c: SwapCtx): { n: number } => {
    const plays = { n: 0 };
    c.legendmod.play = false; c.legendmod.socket = { readyState: 1 }; c.legendmod._lmLife = 1;
    c.play = () => { plays.n++; };
    return plays;
};
groups.at('switch');
/* two players (main + one unit), #118: the switch key goes to the other player, and a dead one
 * confirmed dead on its socket spawns again (it replaced #106's no-spawn rule). The unit's respawn
 * waits while P1 plays (handoff 2026-11-28 section 2): P1 keeps the control until it spawns, then the
 * unit takes it once; the switch back to P1 meanwhile ends that choice. A dead unit not on a socket
 * that takes a spawn (reconnecting here) is not spawned by the key; the roster chip still chooses it. */
if (groups.on()) {
    const e = env({ focus: null, mainAlive: true, units: 1, slots: true });
    const u = deadOn(e.ctx, e.unit(1));
    const swDead = e.ctx.application.multiboxchange();
    check('#118 two players, P1 alive, P2 dead: the switch key respawns P2 once, P1 keeps the control meanwhile (no swap event)',
        swDead === true && !e.ctx.multiboxPlayerEnabled && u.respawns === 1 && pendOf(e.ctx) === u && e.got.length === 0 && e.ctx.lmMbPlayers.selectWhy === 'switch-respawn',
        swDead + ' ' + e.ctx.multiboxPlayerEnabled + ' ' + u.respawns);
    u.active = true; u.cells = 2; u.openSecond = false; u.beforecalculation(); LCW.put(e.ctx.lmMbPlayers, u);
    check('    ... its spawn: the unit controlled, one event', e.ctx.multiboxPlayerEnabled === 1 && e.got.join() === '1<0' && !pendOf(e.ctx), e.got.join());
    {
        const t = env({ focus: null, mainAlive: true, units: 1, slots: true }), w = deadOn(t.ctx, t.unit(1));
        const ok1 = t.ctx.application.multiboxchange(), ok2 = t.ctx.application.multiboxchange();
        w.active = true; w.cells = 2; w.openSecond = false; w.beforecalculation(); LCW.put(t.ctx.lmMbPlayers, w);
        check('    ... switch key to the dead P2, then back to P1 before it spawns: the choice ended, its spawn takes nothing, one respawn',
            ok1 && ok2 && !t.ctx.multiboxPlayerEnabled && t.got.length === 0 && !pendOf(t.ctx) && w.respawns === 1, t.got.join() + ' ' + w.respawns);
    }
    {
        const t = env({ focus: null, mainAlive: true, units: 1, slots: true }), w = t.unit(1);
        w.active = false; w.socket = { readyState: 3 }; w._lmLife = 1; w._lmDeadIdle = true;
        LCW.put(t.ctx.lmMbPlayers, w);
        const sw = t.ctx.application.multiboxchange();
        /* owner 2026-12-11 (Tab steps through every player): a unit reconnecting is chosen, never spawned by the key */
        check('    ... P2 dead on a socket that is closing (reconnecting): the switch key chooses it (the next player) with zero respawns',
            sw === true && t.ctx.multiboxPlayerEnabled === 1 && w.respawns === 0 && !pendOf(t.ctx), sw + ' ' + w.respawns + ' ' + t.ctx.multiboxPlayerEnabled);
        t.ctx.application.mbSelectPlayer(1);
        t.ctx.application.mbSelectPlayer(2);
        check('    ... the roster chip still chooses it (its respawn asked, P1 keeps the control)', w.respawns === 1 && pendOf(t.ctx) === w && !t.ctx.multiboxPlayerEnabled, w.respawns);
        w.socket = { readyState: 1 }; w.connectionOpened = true; LCW.put(t.ctx.lmMbPlayers, w);
        t.ctx.application.mbSelectPlayer(1);
    }
    e.ctx.legendmod.play = false;
    const swNoSock = e.ctx.application.multiboxback();
    check('    ... P1 dead without a socket: the switch key stays on the living P2 and never calls play()',
        swNoSock === false && e.ctx.multiboxPlayerEnabled === 1 && e.ctx.legendmod.play === false, swNoSock + ' ' + e.ctx.multiboxPlayerEnabled);
    const plays = p1Lobby(e.ctx);
    e.got.length = 0;
    const swP1 = e.ctx.application.multiboxback();
    check('#118 / #186 MB-R01 two players, P1 dead in its lobby on an open socket, P2 alive: Tab presses Play once and keeps controlling P2 until P1 spawns',
        swP1 === true && e.ctx.multiboxPlayerEnabled === 1 && e.ctx.lmMbPlayers.p1Pending() === true && plays.n === 1 && e.got.length === 0 && u.respawns === 1,
        swP1 + ' focus=' + e.ctx.multiboxPlayerEnabled + ' pend=' + e.ctx.lmMbPlayers.p1Pending() + ' plays=' + plays.n + ' ' + e.got.join());
    const swCancel = e.ctx.application.multiboxchange();
    const pendAfterCancel = e.ctx.lmMbPlayers.p1Pending();
    const swJoin = e.ctx.application.multiboxchange();
    check('    ... R10 symmetric Tab before spawn cancels P1 pending focus back to P2 (no second Play); the next Tab within 15 s chooses P1 again, joining its Play on the way (no second one), P2 kept until P1 spawns',
        swCancel === true && pendAfterCancel === false && swJoin === true && e.ctx.lmMbPlayers.p1Pending() === true && e.ctx.multiboxPlayerEnabled === 1 && plays.n === 1,
        swCancel + ' ' + pendAfterCancel + ' ' + swJoin + ' ' + e.ctx.lmMbPlayers.p1Pending() + ' ' + plays.n);
    e.ctx.lmMbPlayers.clearP1Focus();
    e.ctx.lmMbPlayers._lmP1Play!.at -= 15000;
    const swLate = e.ctx.application.multiboxchange();
    const pendBeforeSpawn = e.ctx.lmMbPlayers.p1Pending() === true && e.ctx.multiboxPlayerEnabled === 1;
    e.ctx.legendmod.play = true; e.ctx.legendmod._lmLife = 2; e.ctx.legendmod.playerCells = [];
    const notSettledWithoutCell = e.ctx.lmMbPlayers.settleP1Focus();
    const stillPendWithoutCell = e.ctx.multiboxPlayerEnabled === 1;
    e.ctx.legendmod.playerCells = [{}];
    const settled = e.ctx.lmMbPlayers.settleP1Focus();
    check('    ... 15 s later, still dead on the same socket: Play pressed again while P2 stays active, waits for own cell, then P1 takes focus',
        swLate === true && plays.n === 2 && pendBeforeSpawn && !notSettledWithoutCell && stillPendWithoutCell && settled === true && !e.ctx.multiboxPlayerEnabled && e.got.join() === '0<1',
        swLate + ' ' + plays.n + ' pend=' + pendBeforeSpawn + ' noCell=' + notSettledWithoutCell + ' settled=' + settled + ' focus=' + e.ctx.multiboxPlayerEnabled);
    e.ctx.legendmod.play = false; e.ctx.legendmod.playerCells = []; e.ctx.legendmod._lmLife = 3; e.ctx.multiboxPlayerEnabled = 1; e.got.length = 0;
    e.ctx.lmMbPlayers._lmP1Play!.at = Date.now();
    const swLife = e.ctx.application.multiboxchange();
    check('    ... a new life since (spawned and died again): the Play of the old life holds nothing back', swLife === true && plays.n === 3 && e.ctx.multiboxPlayerEnabled === 1, swLife + ' ' + plays.n);
    /* bh17: the wall clock set back a minute after that Play (its stamp now in the future): the negative age
     * held every further Play back until the clock caught up; it now holds nothing back */
    e.ctx.lmMbPlayers.clearP1Focus();
    e.ctx.multiboxPlayerEnabled = 1;
    const p1Play = e.ctx.lmMbPlayers._lmP1Play;
    if (p1Play) p1Play.at = Date.now() + 60000;
    const swBack60 = e.ctx.application.multiboxchange();
    check('    ... bh17: a Play stamped before a wall clock set back a minute holds nothing back: the key presses Play again',
        !!p1Play && swBack60 === true && plays.n === 4, swBack60 + ' ' + plays.n);
}
/* #120: the owner's sequence with "Background auto-respawn" on (the Multibox preset): P1 dies while
 * P2 lives, the focus is on P2 and P1's auto-respawn presses Play at its death (the real
 * application.autoResp). That Play is on the way like the one of a user's choice: the switch key
 * pressed before P1 spawns sends no second one (it stays on the living P2). An auto-respawn that
 * pressed nothing (no enabled Play button) holds nothing back. */
if (groups.on()) {
    const ar = [block(v4, '        autoResp() {'), block(v4, '        _lmAutoRespawnDue() {')].every(Boolean) ? [block(v4, '        autoResp() {'), block(v4, '        _lmAutoRespawnDue() {')].join(',\n') : '';
    for (const clicked of [true, false]) {
        const e = env({ focus: 1, mainAlive: true, units: 1, slots: true });
        const plays = p1Lobby(e.ctx);
        e.ctx.defaultmapsettings = { autoResp: true, mbAutoRespawn: true };
        if (ar) vm.runInContext('Object.assign(application, {\n' + ar + ',\nsetAutoResp() { },\n_lmMenuAwaitRespawn() { },\n_lmTriggerMenuPlay() { if (!' + clicked + ') return false; window.play(); return true; } });', e.ctx);
        const app = e.ctx.application as SwapCtx['application'] & { autoResp?: () => void };
        if (app.autoResp) app.autoResp();
        const afterAuto = plays.n;
        const sw = e.ctx.application.multiboxchange();
        if (clicked) {
            check('#120 two players, P1 dead beside the living, focused P2: its auto-respawn Play (one), then the switch key before P1 spawns: P1 chosen with that Play (no second one), P2 keeps the focus until P1 spawns',
                !!ar && afterAuto === 1 && sw === true && plays.n === 1 && e.ctx.multiboxPlayerEnabled === 1 && e.ctx.lmMbPlayers.p1Pending() && e.got.length === 0,
                afterAuto + ' ' + sw + ' ' + plays.n + ' ' + e.ctx.multiboxPlayerEnabled + ' ' + e.got.join());
            e.ctx.lmMbPlayers.clearP1Focus();
            e.ctx.lmMbPlayers._lmP1Play!.at -= 15000;
            const swLate = e.ctx.application.multiboxchange();
            const keptLate = e.ctx.multiboxPlayerEnabled === 1 && e.ctx.lmMbPlayers.p1Pending();
            e.ctx.legendmod.play = true; e.ctx.legendmod._lmLife = (e.ctx.legendmod._lmLife || 0) + 1; e.ctx.legendmod.playerCells = [{}];
            const settledLate2 = e.ctx.lmMbPlayers.settleP1Focus();
            check('    ... 15 s later, still dead on the same socket: the key chooses P1 and presses Play once (keeping P2 until P1 spawns)', swLate === true && plays.n === 2 && keptLate && settledLate2 && !e.ctx.multiboxPlayerEnabled, swLate + ' ' + plays.n);
        } else {
            check('    ... an auto-respawn that pressed no Play: the switch key chooses P1 and presses Play once (keeping P2 until P1 spawns)', afterAuto === 0 && sw === true && plays.n === 1 && e.ctx.multiboxPlayerEnabled === 1 && e.ctx.lmMbPlayers.p1Pending(), afterAuto + ' ' + sw + ' ' + plays.n);
        }
    }
}
/* #120: the user's own Play from the menu (the real application.onPlay, run once per menu Play) for the
 * dead P1 in focus ("Auto-switch focus after death" off), P2 alive: the switch key goes to the living P2,
 * and the switch key again before P1 spawns presses no second Play (it stays on P2); 15 s later it may.
 * Play pressed while P1 lives (back to the game from the menu) holds nothing back. */
if (groups.on()) {
    const op = block(v4, '        onPlay() {');
    const load = (c: SwapCtx): void => {
        if (op) vm.runInContext('var _lmAddrHostIs = function () { return false; }, ogario = legendmod;\nObject.assign(application, {\n' + op + ',\nplay() { window.play(); } });', c);
    };
    const e = env({ focus: null, mainAlive: true, units: 1, slots: true });
    const plays = p1Lobby(e.ctx);
    e.ctx.defaultmapsettings = { mbSwitchAfterDeath: false };
    load(e.ctx);
    const app = e.ctx.application as SwapCtx['application'] & { onPlay?: () => void };
    if (app.onPlay) app.onPlay();
    const afterPlay = plays.n;
    const sw1 = e.ctx.application.multiboxchange(), f1 = e.ctx.multiboxPlayerEnabled;
    const sw2 = e.ctx.application.multiboxchange();
    check('#120 two players, the dead P1 in focus, P2 alive: Play from the menu (one), the switch key to P2, the switch key again before P1 spawns: P1 chosen with that Play (no second one), P2 keeps the focus until P1 spawns',
        !!op && afterPlay === 1 && sw1 === true && f1 === 1 && sw2 === true && plays.n === 1 && e.ctx.multiboxPlayerEnabled === 1 && e.ctx.lmMbPlayers.p1Pending(),
        afterPlay + ' ' + sw1 + ' ' + f1 + ' ' + sw2 + ' ' + plays.n + ' ' + e.ctx.multiboxPlayerEnabled);
    e.ctx.lmMbPlayers.clearP1Focus();
    if (e.ctx.lmMbPlayers._lmP1Play) e.ctx.lmMbPlayers._lmP1Play.at -= 15000;
    const swLate = e.ctx.application.multiboxchange();
    const stillOnP2 = e.ctx.multiboxPlayerEnabled === 1 && e.ctx.lmMbPlayers.p1Pending() === true;
    e.ctx.legendmod.play = true; e.ctx.legendmod._lmLife = (e.ctx.legendmod._lmLife || 0) + 1; e.ctx.legendmod.playerCells = [{}];
    const settledLate = e.ctx.lmMbPlayers.settleP1Focus();
    check('    ... 15 s later, still dead on the same socket: the key presses Play once, keeps P2 until P1 spawns, then moves focus to P1',
        swLate === true && plays.n === 2 && stillOnP2 && settledLate && !e.ctx.multiboxPlayerEnabled, swLate + ' ' + plays.n);
    const a = env({ focus: null, mainAlive: true, units: 1, slots: true });
    a.ctx.defaultmapsettings = {};
    load(a.ctx);
    const aApp = a.ctx.application as SwapCtx['application'] & { onPlay?: () => void };
    if (aApp.onPlay) aApp.onPlay();
    check('    ... Play from the menu while P1 lives: no Play stamped', !!op && !a.ctx.lmMbPlayers._lmP1Play, JSON.stringify(a.ctx.lmMbPlayers._lmP1Play));
}
/* owner report 2026-12-11 (BUG 1): P1, P2 and P3, P1 dead in its lobby on an open socket (its chip without
 * mass). Tab switched only P2 -> P3 -> P2 (#118 skipped the dead P1 while another lived). Now Tab goes
 * P2 -> P3 -> P1 (one Play, P3 kept in control until P1 spawns) -> P2; the switch-back key the other way;
 * a unit offline (no socket, no reconnect) or removed is passed. Fails on the old code ('2,2' never P1). */
if (groups.on()) {
    const e = env({ focus: 1, mainAlive: true, units: 2, slots: true });
    const plays = p1Lobby(e.ctx), R = e.ctx.lmMbPlayers;
    const f = (): number => e.ctx.multiboxPlayerEnabled || 0;
    e.ctx.application.multiboxchange();
    const toP3 = f();
    const toP1 = e.ctx.application.multiboxchange();
    const pendP1 = R.p1Pending() === true && f() === 2 && plays.n === 1;
    e.ctx.legendmod.play = true; e.ctx.legendmod._lmLife = 2; e.ctx.legendmod.playerCells = [{}];
    const settled = R.settleP1Focus();
    const atP1 = f();
    e.ctx.application.multiboxchange();
    const toP2 = f();
    check('BUG 1 Tab P1 -> P2 -> P3 -> P1: from P2 the living P3, then the dead P1 (one Play, P3 controlled until P1 spawns, then P1), then P2',
        toP3 === 2 && toP1 === true && pendP1 && settled === true && atP1 === 0 && toP2 === 1 && plays.n === 1,
        [toP3, toP1, pendP1, settled, atP1, toP2, plays.n].join(' / '));
    const back: number[] = [];
    for (let i = 0; i < 3; i++) { e.ctx.application.multiboxback(); back.push(f()); }
    check('    ... the switch-back key (-1) the other way: P2 -> P1 -> P3 -> P2', back.join() === '0,2,1' && plays.n === 1, back.join());
    const p3 = e.unit(2);
    p3.socket = null; p3.reconnectTimer = null; p3.active = false; LCW.put(R, p3);
    const skipOff = e.ctx.application.multiboxchange(), afterOff = f();
    e.unit(1)._lmRemoved = true;
    const onlyOffline = e.ctx.application.multiboxchange();
    check('    ... P3 offline (no socket, no reconnect): passed, P2 -> P1; then P2 removed: nothing to switch to (false, P1 kept), zero respawns',
        skipOff === true && afterOff === 0 && onlyOffline === false && f() === 0 && p3.respawns === 0 && e.unit(1).respawns === 0,
        [skipOff, afterOff, onlyOffline, f()].join(' / '));
}
/* more players (owner 2026-12-11: "p1,p2,p3 means it should change player with tab"): the switch keys
 * step through every player in slot order, the dead and connecting ones too; a dead one on a socket that
 * takes no spawn (#118: none here, their sockets are not open) is chosen without a spawn; choosing a dead
 * slot explicitly via roster spawns it. */
if (groups.on()) {
    const e = env({ focus: null, mainAlive: true, units: 4, slots: true });
    e.unit(2).active = false; e.unit(3).active = null;
    const seen: number[] = [];
    for (let i = 0; i < 5; i++) { e.ctx.application.multiboxchange(); seen.push(e.ctx.multiboxPlayerEnabled || 0); }
    check('five players, P3 dead and P4 connecting: next goes P1 -> P2 -> P3 -> P4 -> P5 -> P1, zero respawns', seen.join() === '1,2,3,4,0' && e.unit(2).respawns === 0 && e.unit(3).respawns === 0, seen.join());
    const back: number[] = [];
    for (let i = 0; i < 5; i++) { e.ctx.application.multiboxback(); back.push(e.ctx.multiboxPlayerEnabled || 0); }
    check('    ... back the same players the other way (P1 -> P5 -> P4 -> P3 -> P2 -> P1)', back.join() === '4,3,2,1,0' && e.unit(2).respawns === 0 && e.unit(3).respawns === 0, back.join());
    e.ctx.application.mbSelectPlayer(2);
    check('    ... choosing the dead P3 itself (P2 plays): it spawns again, P2 keeps the control until it spawns', e.ctx.application.mbSelectPlayer(3) === true && e.ctx.multiboxPlayerEnabled === 1 &&
        e.unit(2).respawns === 1 && pendOf(e.ctx) === e.unit(2));
    check('    ... an empty slot cannot be chosen', e.ctx.application.mbSelectPlayer(6) === false && e.ctx.multiboxPlayerEnabled === 1 && pendOf(e.ctx) === e.unit(2));
    for (let n = 1; n <= 4; n++) { e.unit(n).active = false; LCW.put(e.ctx.lmMbPlayers, e.unit(n)); }
    e.ctx.legendmod.play = false;
    e.ctx.application.mbSelectPlayer(1);
    e.ctx.legendmod.play = false;
    const swAllDead = e.ctx.application.multiboxchange();
    const allDeadFocus = e.ctx.multiboxPlayerEnabled, allDeadResp = e.unit(1).respawns;
    check('    ... nobody alive, none on a socket that takes a spawn (#118): the switch key chooses P2 with zero respawns; explicit roster then spawns it',
        swAllDead === true && allDeadFocus === 1 && allDeadResp === 0 && e.ctx.application.mbSelectPlayer(2) === true && e.ctx.multiboxPlayerEnabled === 1 && e.unit(1).respawns === 1,
        swAllDead + ' ' + allDeadFocus + ' ' + allDeadResp + ' ' + e.unit(1).respawns);
}
/* the low-level focus call (lmSetMbUnit) and a unit of ours that is offline (lmMbStatus: no socket
 * and no reconnect pending, nothing brings it back): refused like a removed one (the focus stays
 * where it can stay, else lmMbFallbackUnit); a dead unit still connected, connecting or with its
 * reconnect pending takes it, and the dead offline unit the player chooses (respawn opens its
 * socket first) too */
if (groups.on()) {
    const e = env({ focus: null, mainAlive: true, units: 3, slots: true });
    const u = e.unit(2), f = (): number => e.ctx.multiboxPlayerEnabled || 0;
    u.active = false; u.socket = null; u.reconnectTimer = null;
    e.ctx.lmSetMbUnit(2);
    check('lmSetMbUnit: P3 dead and offline (no socket, no reconnect): refused, P1 keeps the focus, no event', f() === 0 && e.got.length === 0, f() + ' / ' + e.got.join());
    e.ctx.lmSetMbUnit(1); e.ctx.lmSetMbUnit(2);
    check('    ... the living P2 in focus keeps it', f() === 1 && e.got.join() === '1<0', f() + ' / ' + e.got.join());
    e.ctx.lmSetMbUnit(0); e.ctx.legendmod.play = false; e.got.length = 0;
    e.ctx.lmSetMbUnit(2);
    check('    ... P1 dead in focus: moved on as for a removed unit (the living P2), never to P3', f() === 1 && e.got.join() === '1<0', f() + ' / ' + e.got.join());
    u.reconnectTimer = 7;
    e.ctx.lmSetMbUnit(2);
    check('    ... its reconnect pending: the dead P3 takes it (it comes back by itself)', f() === 2);
    e.ctx.lmSetMbUnit(1); u.reconnectTimer = null; u.socket = {};
    e.ctx.lmSetMbUnit(2);
    check('    ... connected (socket open or opening): the dead P3 takes it, as before', f() === 2);
    e.ctx.lmSetMbUnit(1); u.socket = null;
    for (let n = 1; n <= 3; n++) e.unit(n).active = false;
    u.respawn = function (this: SwapUnit) { this.respawns++; this.socket = {}; };
    check('    ... nobody alive, the player chooses the offline P3: respawn opens its socket, it is taken and spawned',
        e.ctx.application.mbSelectPlayer(3) === true && f() === 2 && u.respawns === 1, f() + ' / ' + u.respawns);
}
/* the switch keys with nothing alive and no player on a socket that takes a spawn (#118: their
 * sockets not open, P1 without one): no dead unit is chosen or spawned and the death menu stays
 * untouched; explicit selection (mbSelectPlayer) picks and spawns the dead unit while a captcha
 * (lmMbRemoveUnit) shows the menu again, and the switch key to another living unit hides the menu.
 * The same with the units confirmed dead on their open sockets: the key respawns the first one in its
 * direction (only that one), it takes the focus at once (nothing of ours to steer) and the death menu
 * stays latched for its spawn (setDeathMenuAt), not hidden. */
if (groups.on()) {
    for (const key of ['multiboxchange', 'multiboxback'] as const) {
        const e = env({ focus: null, mainAlive: false, units: 2, slots: true });
        let hidden = 0;
        e.ctx.application.hideMenu = () => { hidden++; };
        e.unit(1).active = false; e.unit(2).active = false;
        LCW.put(e.ctx.lmMbPlayers, e.unit(1)); LCW.put(e.ctx.lmMbPlayers, e.unit(2));
        e.ctx._lmMbDeathMenuAt = 123;
        const sw = e.ctx.application[key]();
        const swTo = key === 'multiboxchange' ? 1 : 2;
        check(key + ', nothing alive, none recoverable (#118): the next player in that direction chosen with zero respawns, the death menu kept (not hidden)',
            sw === true && hidden === 0 && e.ctx.multiboxPlayerEnabled === swTo && e.unit(1).respawns === 0 && e.unit(2).respawns === 0 && !!e.ctx._lmMbDeathMenuAt,
            hidden + ' hidden, focus ' + e.ctx.multiboxPlayerEnabled);
        e.ctx.lmSetMbUnit(0);
        const u1 = e.unit(1);
        e.ctx.application.mbSelectPlayer(2);
        const t = e.ctx.lmMbFocused();
        const shown = e.ctx.menuShown;
        e.ctx.lmMbRemoveUnit(t, 'removed');
        check('    ... explicit roster selection spawns it and a captcha removal re-shows the menu with focus on P1',
            t === u1 && u1.respawns === 1 && e.ctx.menuShown === shown + 1 && !e.ctx.multiboxPlayerEnabled,
            [t === u1, u1.respawns, e.ctx.menuShown - shown, e.ctx.multiboxPlayerEnabled].join('/'));
    }
    for (const key of ['multiboxchange', 'multiboxback'] as const) {
        const e = env({ focus: null, mainAlive: false, units: 2, slots: true });
        let hidden = 0;
        e.ctx.application.hideMenu = () => { hidden++; };
        deadOn(e.ctx, e.unit(1)); deadOn(e.ctx, e.unit(2));
        e.ctx._lmMbDeathMenuAt = 0;
        const want = key === 'multiboxchange' ? e.unit(1) : e.unit(2), other = want === e.unit(1) ? e.unit(2) : e.unit(1);
        const sw = e.ctx.application[key]();
        check('#118 ' + key + ', nothing alive, P2 and P3 confirmed dead: one respawn of ' + (want === e.unit(1) ? 'P2' : 'P3') + ', the focus on it, the death menu latched (not hidden)',
            sw === true && want.respawns === 1 && other.respawns === 0 && e.ctx.multiboxPlayerEnabled === want.number && hidden === 0 && !!e.ctx._lmMbDeathMenuAt,
            [sw, want.respawns, other.respawns, e.ctx.multiboxPlayerEnabled, hidden, e.ctx._lmMbDeathMenuAt].join('/'));
    }
    const e = env({ focus: null, mainAlive: true, units: 2, slots: true });
    let hidden = 0;
    e.ctx.application.hideMenu = () => { hidden++; };
    e.unit(1).active = false;
    e.ctx.application.multiboxchange();
    const shown = e.ctx.menuShown;
    e.ctx.lmMbRemoveUnit(e.unit(1), 'removed');
    check('switch key to a dead unit while the main player lives: the menu goes; its removal shows none', hidden === 1 && e.ctx.menuShown === shown, hidden + ' / ' + (e.ctx.menuShown - shown));
}
/* #118 + #186 MB-AR02 switch matrix: 2 to 6 players (P1 and 1-5 units in their slots), every alive / dead
 * mix, every player in focus, both directions (multiboxchange / multiboxback), under both policies (effective
 * auto-respawn OFF and ON): owner 2026-12-11, the key goes to the NEXT player in slot order in that direction,
 * whatever its life: a living one is switched to (no spawn), a dead one confirmed dead on its open socket
 * respawns ('switch-respawn', 1 spawn; P1: one Play), the living player in control keeping it until that spawn. */
if (groups.on()) {
    let cases = 0, recoveries = 0, live = 0, casesAuto = 0, recoveriesAuto = 0, liveAuto = 0;
    const bad: string[] = [];
    for (const autoPolicy of [false, true]) {
        for (let n = 2; n <= 6; n++) {
            const e = env({ focus: null, mainAlive: true, units: n - 1, slots: true });
            const c = e.ctx, R = c.lmMbPlayers, us = c.spects.slice();
            const dms = c.defaultmapsettings || (c.defaultmapsettings = {});
            dms['autoResp'] = autoPolicy;
            dms['mbAutoRespawn'] = autoPolicy;
            let plays = 0;
            c.play = () => { plays++; };
            for (let mask = 0; mask < (1 << n); mask++) {
                for (let cur = 0; cur < n; cur++) {
                    for (const dir of [1, -1]) {
                        const alive = (i: number): boolean => !!(mask & (1 << i));
                        c.legendmod.play = alive(0); c.legendmod.socket = { readyState: 1 }; c.legendmod._lmLife = 1;
                        us.forEach((u, j) => {
                            u.active = alive(j + 1); u.cells = alive(j + 1) ? 1 : 0; u.socket = { readyState: 1 }; u.connectionOpened = true;
                            u._lmLife = 1; u._lmDeadIdle = !alive(j + 1); u.respawns = 0; u._lmWantFocusAt = 0; u._lmFocusOnSpawn = false; u._lmFocusWait = 0;
                            LCW.put(R, u);
                        });
                        R._lmP1Play = null; R.clearP1Focus(); plays = 0;
                        c.multiboxPlayerEnabled = cur ? us[cur - 1].number : null;
                        const want = (cur + dir + n) % n, wantLive = alive(want);
                        const ret = dir > 0 ? c.application.multiboxchange() : c.application.multiboxback();
                        const focus = c.multiboxPlayerEnabled || 0, sends = us.map((u) => u.respawns);
                        const totalResp = sends.reduce((a, b) => a + b, 0);
                        let ok: boolean;
                        if (wantLive) ok = ret === true && focus === (want ? us[want - 1].number : 0) && totalResp === 0 && plays === 0;
                        else if (want === 0) {
                            const keep = alive(cur);
                            ok = ret === true && plays === 1 && totalResp === 0 &&
                                (keep ? focus === (cur ? us[cur - 1].number : 0) && c.lmMbPlayers.p1Pending() : focus === 0);
                        }
                        else {
                            const t = us[want - 1], keep = alive(cur);
                            ok = ret === true && t.respawns === 1 && totalResp === 1 && plays === 0 &&
                                (keep ? focus === (cur ? us[cur - 1].number : 0) && pendOf(c) === t : focus === t.number);
                        }
                        if (!autoPolicy) {
                            cases++;
                            if (wantLive) live++; else recoveries++;
                        } else {
                            casesAuto++;
                            if (wantLive) liveAuto++; else recoveriesAuto++;
                        }
                        if (!ok && bad.length < 5) bad.push('auto=' + autoPolicy + ' ' + n + 'p mask ' + mask.toString(2) + ' focus P' + (cur + 1) + ' dir ' + dir + ': want P' + (want + 1) + (wantLive ? ' live' : ' dead') +
                            ', got ' + ret + ' focus ' + focus + ' resp ' + sends.join('') + ' plays ' + plays);
                    }
                }
            }
            us.forEach((u) => LCW.put(R, u));
        }
    }
    check('#118 + #186 MB-AR02 switch matrix 2-6 players: the next player in slot order, a dead one respawned, the same with auto-respawn OFF (' + cases + ' cases, ' + recoveries + ' recoveries/' + live + ' live) and ON (' + casesAuto + ' cases, ' + recoveriesAuto + ' recoveries/' + liveAuto + ' live)',
        !bad.length && cases === 1280 && casesAuto === 1280 && recoveries === 640 && live === 640 && recoveriesAuto === recoveries && liveAuto === live, bad.join(' | '));
}
/* #118 not recoverable by the key: a unit connecting, in its handshake or login, before its first life,
 * its first spawn or a respawn already asked for (manual or Background auto-respawn: joined, not sent
 * again), reconnecting, offline, removed, or no longer in its slot; P1 without a socket, connecting,
 * reconnecting, spectating, not ready for a spawn, or with a Play on the way (Quick Respawn's request).
 * Two players: the key does nothing (false, no spawn, the focus kept); three: it passes that one to the
 * next dead unit that is recoverable. */
if (groups.on()) {
    const unitStates: Array<[string, (c: SwapCtx, u: SwapUnit) => void]> = [
        ['connecting', (_c, u) => { u.socket = { readyState: 0 }; }],
        ['handshake', (_c, u) => { u.connectionOpened = false; }],
        ['login', (c, u) => { c.MultiPending = u; }],
        ['never spawned (lobby, no life)', (_c, u) => { u._lmLife = 0; u._lmDeadIdle = false; }],
        ['first spawn sent', (_c, u) => { u._lmLife = 0; u._lmDeadIdle = false; u.connectionGeneration = 1; u._lmSpawnGen = 1; }],
        ['respawn asked', (_c, u) => { u._lmIdleReq = -1; u._lmDeadIdle = false; }],
        ['auto-respawn armed', (_c, u) => { u._lmAutoRespTimer = 5; }],
        ['reconnecting', (_c, u) => { u.socket = { readyState: 3 }; }],
        ['offline', (_c, u) => { u.socket = null; u.reconnectTimer = null; }],
        ['removed', (_c, u) => { u._lmRemoved = true; }],
        ['no longer in its slot', (c, u) => { (c.lmMbPlayers as unknown as { release(s: unknown, e: unknown): boolean }).release(u.slotId, u.slotEpoch); }]
    ];
    const bad: string[] = [];
    const skipped = new Set(['offline', 'removed', 'no longer in its slot']);
    for (const [name, set] of unitStates) {
        for (const n of [2, 3]) {
            const e = env({ focus: null, mainAlive: true, units: n - 1, slots: true });
            const u = deadOn(e.ctx, e.unit(1)), v = n === 3 ? deadOn(e.ctx, e.unit(2)) : null;
            set(e.ctx, u);
            LCW.put(e.ctx.lmMbPlayers, u);
            const ret = e.ctx.application.multiboxchange();
            /* owner 2026-12-11: a unit still ours (connecting, logging in, spawning, reconnecting) is the next player:
             * chosen without a spawn of the key's own; one removed, offline or out of its slot is passed */
            const ok = !skipped.has(name) ? ret === true && u.respawns === 0 && e.ctx.multiboxPlayerEnabled === u.number && !pendOf(e.ctx) && (!v || v.respawns === 0)
                : n === 2 ? ret === false && u.respawns === 0 && !e.ctx.multiboxPlayerEnabled && !pendOf(e.ctx)
                : ret === true && u.respawns === 0 && !!v && v.respawns === 1 && pendOf(e.ctx) === v && !e.ctx.multiboxPlayerEnabled;
            if (!ok) bad.push(name + ' (' + n + 'p): ' + ret + ' ' + u.respawns + (v ? '/' + v.respawns : ''));
            if (u._lmRemoved) u._lmRemoved = false;
            e.ctx.MultiPending = null;
            LCW.put(e.ctx.lmMbPlayers, u);
        }
    }
    const p1States: Array<[string, (c: SwapCtx) => void]> = [
        ['no socket', (c) => { c.legendmod.socket = null; }],
        ['connecting', (c) => { c.legendmod.socket = { readyState: 0 }; c.legendmod._lmConnState = 'connecting'; }],
        ['reconnect wait', (c) => { c.legendmod._lmConnState = 'reconnect-wait'; }],
        ['spectating', (c) => { c.legendmod.isSpectateEnabled = true; }],
        ['World Spectate', (c) => { c.legendmod._isWorldSpectating = true; }],
        ['not ready for a spawn', (c) => { (c.legendmod as unknown as { _lmSpawnReady(): boolean })._lmSpawnReady = () => false; }],
        ['Quick Respawn on the way', (c) => { c.application._lmQuickReq = { target: c.legendmod }; c.application._lmQuickValid = () => true; }]
    ];
    for (const [name, set] of p1States) {
        const e = env({ focus: 1, mainAlive: true, units: 1, slots: true });
        const plays = p1Lobby(e.ctx);
        set(e.ctx);
        const ret = e.ctx.application.multiboxback();
        /* Quick Respawn's Play on the way: P1 chosen with it (pending, no second Play); else nothing to control: passed */
        const joins = name === 'Quick Respawn on the way';
        if (!(ret === joins && plays.n === 0 && e.ctx.multiboxPlayerEnabled === 1 && e.ctx.lmMbPlayers.p1Pending() === joins)) bad.push('P1 ' + name + ': ' + ret + ' ' + plays.n);
    }
    check('#118 not recoverable by the key (' + unitStates.length + ' unit states with two and three players, ' + p1States.length + ' P1 states): no spawn; a unit still ours chosen, one removed / offline / out of its slot passed to the next one',
        !bad.length, bad.join(' | '));
}
/* #118 Full Map on: the tiles (player false) are no players and the units keep their sources (16+)
 * and slots; the key respawns the unit by its slot, never a tile, and leaves the tile alone */
if (groups.on()) {
    const e = env({ focus: null, mainAlive: true, units: 1 });
    const c = e.ctx, R = c.lmMbPlayers;
    c.defaultmapsettings = { autoResp: true, mbAutoRespawn: true };
    c.spects.length = 0;
    const tile = new c.Unit(1); tile.player = false; tile.tile = 0;
    c.spects.push(tile);
    const mk = (n: number): SwapUnit => { const u = new c.Unit(n), r = R.reserve(); u.slotId = r.slotId; u.slotEpoch = r.slotEpoch; R.attach(u); c.spects.push(u); return u; };
    const u16 = deadOn(c, mk(16)), u17 = mk(17);
    const seen: number[] = [];
    for (let i = 0; i < 3; i++) { c.application.multiboxchange(); seen.push(c.multiboxPlayerEnabled || 0); }
    const cycleResp = u16.respawns;
    deadOn(c, u17);
    c.multiboxPlayerEnabled = null;
    const ret = c.application.multiboxback();
    check('#118 Full Map on (tile 1, units 16 in P2 and 17 in P3): the key cycles P1 -> P2 (dead: respawned by its slot, source 16; P1 keeps the control) -> P3 -> P1 (' + seen.join() + '), back from P1 respawns the dead P3, the tile untouched',
        seen.join() === '0,17,0' && cycleResp === 1 && ret === true && u17.respawns === 1 && u16.respawns === 1 && tile.respawns === 0 && pendOf(c) === u17 && u16.slotId === 2 && !c.multiboxPlayerEnabled,
        seen.join() + ' ' + ret + ' ' + u16.respawns + '/' + u17.respawns + '/' + tile.respawns);
}
/* #118 the selection operation itself: 'switch-respawn' of a player the key may not spawn is refused
 * (false, nothing counted, no spawn); 'select' never spawns a dead unit, with a living player in focus
 * or none (the select-only branch of application._lmMbFocus does not fall through to a respawn) */
if (groups.on()) {
    const e = env({ focus: null, mainAlive: true, units: 2, slots: true });
    const c = e.ctx, R = c.lmMbPlayers as SwapCtx['lmMbPlayers'] & { selectPlayer(t: unknown, w: string): boolean; selectCount: number };
    const u = e.unit(1), v = deadOn(c, e.unit(2));
    u.active = false; u.socket = { readyState: 3 }; u._lmLife = 1; LCW.put(R, u);
    const n0 = R.selectCount, refused = R.selectPlayer(u, 'switch-respawn');
    const sel1 = R.selectPlayer(v, 'select'), r1 = v.respawns;
    c.legendmod.play = false; c.multiboxPlayerEnabled = null;
    const sel2 = R.selectPlayer(v, 'select'), r2 = v.respawns;
    check('#118 selectPlayer: switch-respawn of a unit not recoverable refused (' + refused + ', nothing counted); select never spawns (P1 alive: ' + r1 + ', nobody alive: ' + r2 + ')',
        refused === false && R.selectCount === n0 + 2 && u.respawns === 0 && sel1 === true && sel2 === true && r1 === 0 && r2 === 0,
        [refused, R.selectCount - n0, sel1, sel2, r1, r2].join('/'));
}
/* Free Spectate: one canonical command; Q stays Double Split by default.
 * Old conflicting saved aliases migrate without commandeering Q/V or installing
 * another window listener. No live server is needed for this input contract. */
if (groups.on()) {
    const setup = read(_lmResolvePath('LMexpress/engine/core/input/hotkeys-setup.js'));
    const commands = read(_lmResolvePath('LMexpress/engine/hotkeysCommand.ts'));
    const handler = block(v4, '    function spectateBlind() {');
    const normalize = block(setup, '        normalizeFreeSpectate(legacy) {');
    const freeAction = block(commands, "            'hk-freeSpectate': {");
    const keysOf = block(setup, '        keysOf(id) {');
    const freeKey = block(setup, '        freeSpectateKey() {');
    const isMouseKey = block(setup, '        isMouseKey(key) {');
    if (!handler || !normalize || !freeAction || !keysOf || !freeKey || !isMouseKey) check('Free Spectate canonical code found', false);
    else {
        const sent: string[] = [];
        interface FreeCtx extends vm.Context {
            window: FreeCtx;
            hotkeys: Record<string, string>;
            hotkeysSetup: {
                normalizeFreeSpectate(legacy?: boolean): boolean;
                freeSpectateKey(): string;
            };
            legendmod: { play: boolean };
            core: { specialOn(): void };
            focusSlot: number;
            onkeydown?: (e: {keyCode:number}) => void;
            action?: { 'hk-freeSpectate': { keyDown(): void } };
        }
        const ctx: FreeCtx = {
            console, hotkeys: {}, focusSlot: 1,
            legendmod: { play: false }, core: { specialOn() { sent.push('free'); } },
            hotkeysSetup: null as unknown as FreeCtx['hotkeysSetup'],
            window: null as unknown as FreeCtx
        };
        ctx.window = ctx;
        vm.createContext(ctx);
        ctx['lmMultiboxControlledPlayer'] = () => ctx.focusSlot;
        ctx['lmT'] = (x: string) => x;
        vm.runInContext('window.hotkeysSetup = { defaultFreeSpectateKey: "F8", ' +
            [normalize, keysOf, freeKey, isMouseKey].join(', ') + ' };' +
            'window.action = { ' + freeAction + ' };' + handler + 'spectateBlind();', ctx);
        const cases: Array<[string, Record<string,string>, boolean, string]> = [
            ['legacy Q cannot steal Double Split', { Q:'hk-doubleSplit', 'spec-freeSpectate':'Q' }, true, 'F8'],
            ['legacy V cannot steal Show Spectator', { V:'hk-showSpectator', 'spec-freeSpectate':'V' }, true, 'F8'],
            ['nonconflicting legacy choice E is preserved', { Q:'hk-doubleSplit', 'spec-freeSpectate':'E' }, true, 'E'],
            ['cleared legacy preference remains cleared', { Q:'hk-doubleSplit', 'spec-freeSpectate':'' }, true, ''],
            ['default for a pre-alias save is unoccupied F8', { Q:'hk-doubleSplit' }, true, 'F8'],
            ['F8 already taken means no key is stolen', { Q:'hk-doubleSplit', F8:'hk-showSpectator', 'spec-freeSpectate':'Q' }, true, ''],
            ['modern canonical choice wins over stale alias', { V:'hk-freeSpectate', 'spec-freeSpectate':'Q' }, false, 'V'],
            ['modern unbound preference does not resurrect old alias', { Q:'hk-doubleSplit', 'spec-freeSpectate':'Q' }, false, '']
        ];
        for (const [label, keys, legacy, want] of cases) {
            const beforeQ = keys['Q'], beforeV = keys['V'];
            ctx.hotkeys = keys;
            ctx.hotkeysSetup.normalizeFreeSpectate(legacy);
            const real = Object.keys(ctx.hotkeys).filter(k => ctx.hotkeys[k] === 'hk-freeSpectate');
            check(label, real.join() === want && ctx.hotkeys['spec-freeSpectate'] === want &&
                ctx.hotkeys['Q'] === beforeQ && (!beforeV || ctx.hotkeys['V'] === beforeV),
                JSON.stringify({ real, mirror:ctx.hotkeys['spec-freeSpectate'], q:ctx.hotkeys['Q'], v:ctx.hotkeys['V'] }));
        }
        check('Free Spectate has unique F8 default (Double Split remains Q)',
            commands.indexOf("defaultKey: 'F8'") >= 0 && ctx.hotkeysSetup.freeSpectateKey() === '', 'defaults');
        ctx.hotkeys = { Q:'hk-doubleSplit', F8:'hk-freeSpectate', 'spec-freeSpectate':'F8' };
        ctx.legendmod.play = false;
        ctx.focusSlot = 1;
        ctx.action!['hk-freeSpectate'].keyDown();
        check('free spectate command fires for dead main P1', sent.length === 1, sent.join());
        ctx.legendmod.play = true;
        ctx.action!['hk-freeSpectate'].keyDown();
        ctx.legendmod.play = false;
        ctx.focusSlot = 2;
        ctx.action!['hk-freeSpectate'].keyDown();
        check('command does not affect a live P1 or a focused Multibox unit', sent.length === 1, sent.join());
        ctx.onkeydown!({ keyCode:81 });
        ctx.onkeydown!({ keyCode:86 });
        ctx.onkeydown!({ keyCode:119 });
        check('legacy window handler never dispatches Q/V/F8 or duplicates the command', sent.length === 1, sent.join());
    }
}

/* LM Tiny is standalone but can also be installed beside full Legend Mod: its old V
 * skin-panel shortcut must stop when the canonical LM hotkey controller is bound. */
if (groups.on()) {
    const tiny = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress/addons/LMTiny.user.ts'), 'utf8');
    const guards = tiny.match(/if \(legendOwnsKeys\(\)\)/g) || [];
    check('Tiny yields V and its other fixed keys to the real hotkey owner without losing standalone keys',
        tiny.indexOf('window._lmInputHandlersBound && window.hotkeysSetup') >= 0 && guards.length === 2);
}

/* Sticky cell + the right mouse button (drawRender.drawRMB) with a multibox unit in control: the aim is
 * set beside the selected cell from the cells of the player you control and sent by that player. It
 * used the main player's cells: the shared cursor the unit's cursor loop sends went beside P1 (the unit
 * ran toward P1), and with P1 dead it aimed nothing. */
if (groups.on()) {
    const fns = ['function getActiveSpect(', 'function lmUnitCellsInto(', 'function pickPlayerCellBySize('].map((m) => block(v4, m));
    const rmb = block(v4, '        drawRMB() {');
    if (fns.some((f) => !f) || !rmb) check('Sticky cell right-button aim code found', false);
    else {
        interface RmbCell { targetX: number; targetY: number; size: number; spectator?: number; removed?: boolean }
        interface RmbUnit { number: number; player: boolean; _lmPosAt: number; own: RmbCell[]; getOwnPlayerCells(): RmbCell[]; _lmAimSend(): boolean }
        interface RmbCtx extends vm.Context {
            window: RmbCtx;
            spects: RmbUnit[];
            multiboxPlayerEnabled: number | null;
            legendmod: { selected: number; indexedCells: Record<number, RmbCell>; playerCellIDs: number[]; playerCells: RmbCell[]; cursorX: number; cursorY: number; selectBiggestCell: boolean; _lmLastCursorAt: number; sendPosition(): void };
            R: { drawRMB(): void; _lmRmbSentAt: number; _lmOwnCells?: RmbCell[] };
        }
        const sent: string[] = [];
        const ctx = { console, Date, Math } as unknown as RmbCtx;
        ctx.window = ctx;
        vm.createContext(ctx);
        const unit: RmbUnit = {
            number: 2, player: true, _lmPosAt: 0, own: [{ targetX: 6000, targetY: 4000, size: 100, spectator: 2 }],
            getOwnPlayerCells() { return this.own; },
            _lmAimSend() { sent.push('u2 ' + Math.round(ctx.legendmod.cursorX) + ',' + Math.round(ctx.legendmod.cursorY)); this._lmPosAt = Date.now(); return true; }
        };
        ctx.spects = [unit];
        ctx.legendmod = {
            selected: 9, indexedCells: { 9: { targetX: 3000, targetY: 0, size: 100 } }, playerCellIDs: [1], playerCells: [{ targetX: 0, targetY: 0, size: 100 }],
            cursorX: 0, cursorY: 0, selectBiggestCell: true, _lmLastCursorAt: 0,
            sendPosition() { sent.push('p1 ' + Math.round(ctx.legendmod.cursorX) + ',' + Math.round(ctx.legendmod.cursorY)); ctx.legendmod._lmLastCursorAt = Date.now(); }
        };
        vm.runInContext('var spects = window.spects, LM = window.legendmod, drawRender = { RMB: true }, defaultmapsettings = { stickyCell: true };\n' +
            fns.join('\n') + '\nwindow.R = { _lmRmbSentAt: 0,\n' + rmb + ' };', ctx);
        /* the aim: on the line from the player's cell to the selected one, their gap (edge to edge) from the player's centre */
        const aimOf = (from: RmbCell, to: RmbCell): string => {
            const d = Math.hypot(to.targetX - from.targetX, to.targetY - from.targetY) - (from.size + to.size), a = Math.atan2(to.targetY - from.targetY, to.targetX - from.targetX);
            return Math.round(from.targetX + Math.cos(a) * d) + ',' + Math.round(from.targetY + Math.sin(a) * d);
        };
        const sel = ctx.legendmod.indexedCells[9];
        ctx.multiboxPlayerEnabled = 2;
        ctx.R.drawRMB();
        const p1Alive = sent.join('|');
        sent.length = 0;
        ctx.legendmod.playerCellIDs = [];
        ctx.legendmod.playerCells = [];
        ctx.R._lmRmbSentAt = -1;
        ctx.R.drawRMB();
        const p1Dead = sent.join('|');
        sent.length = 0;
        ctx.multiboxPlayerEnabled = null;
        ctx.legendmod.playerCellIDs = [1];
        ctx.legendmod.playerCells = [{ targetX: 0, targetY: 0, size: 100 }];
        ctx.R._lmRmbSentAt = -1;
        ctx.R.drawRMB();
        const p1Own = sent.join('|');
        check('Sticky cell right button, unit 2 in control (P1 alive / dead): the aim is set from the unit\'s cell and sent by the unit; P1 in control: from P1\'s cell, sent by P1',
            p1Alive === 'u2 ' + aimOf(unit.own[0]!, sel) && p1Dead === p1Alive && p1Own === 'p1 ' + aimOf(ctx.legendmod.playerCells[0]!, sel),
            [p1Alive, p1Dead, p1Own].join(' / '));
    }
}

/* Merge rings and split prediction with multibox units (render-2d-guides.js, the real _lmUnitSplit and
 * markSplitPrediction): a unit counts as split only with more than one own living cell (two units of one
 * cell each are no split, a removed cell and a Full Map tile, player false, never count); the prediction
 * keeps the spawn order and marks at most 16 - count cells of mass 35 or more as splitting. */
if (groups.on()) {
    const fns = ['function getActiveSpect(', 'function lmUnitCellsInto('].map((m) => block(v4, m));
    const meths = ['        _lmUnitSplit() {', '        markSplitPrediction(owner) {'].map((m) => block(v4, m));
    if (fns.concat(meths).some((f) => !f)) check('merge ring and split prediction code found', false);
    else {
        interface SplitCell { size: number; spectator?: number; removed?: boolean; _lmNoSplit?: boolean }
        interface SplitUnit { number: number; player: boolean; own: SplitCell[]; getOwnPlayerCells(): SplitCell[] }
        interface SplitOwner { playerCellIDs: number[]; _lmSplitOrd?: number[] }
        interface SplitCtx extends vm.Context {
            window: SplitCtx;
            spects: SplitUnit[];
            legendmod: { indexedCells: Record<number, SplitCell> };
            R: { _lmUnitSplit(): boolean; markSplitPrediction(owner: SplitOwner): void };
        }
        const ctx = { console, Math } as unknown as SplitCtx;
        ctx.window = ctx;
        vm.createContext(ctx);
        const unit = (n: number, player: boolean, own: SplitCell[]): SplitUnit => ({ number: n, player, own, getOwnPlayerCells() { return this.own; } });
        const u2 = unit(2, true, [{ size: 100, spectator: 2 }]), u3 = unit(3, true, [{ size: 100, spectator: 3 }]);
        ctx.spects = [u2, u3];
        ctx.legendmod = { indexedCells: {} };
        vm.runInContext('var spects = window.spects, LM = window.legendmod;\n' + fns.join('\n') + '\nwindow.R = {\n' + meths.join(',\n') + ' };', ctx);
        const oneEach = ctx.R._lmUnitSplit();
        u3.own.push({ size: 80, spectator: 3 });
        const u3Split = ctx.R._lmUnitSplit();
        (u3.own[1] as SplitCell).removed = true;
        const removed = ctx.R._lmUnitSplit();
        ctx.spects = [u2, unit(4, false, [{ size: 100, spectator: 4 }, { size: 100, spectator: 4 }])];
        vm.runInContext('spects = window.spects;', ctx);
        const tile = ctx.R._lmUnitSplit();
        check('merge rings with multibox units (_lmUnitSplit): two units of one cell each no, a unit of two cells yes, its removed cell no, a Full Map tile of two cells no',
            !oneEach && u3Split && !removed && !tile, [oneEach, u3Split, removed, tile].join());
        /* 14 own cells, the first below mass 35: two split (16 - 14), in spawn order */
        for (let id = 1; id <= 15; id++) ctx.legendmod.indexedCells[id] = { size: id === 1 ? 50 : 100 };
        const owner: SplitOwner = { playerCellIDs: [] };
        const marks = (): string => Object.keys(ctx.legendmod.indexedCells).filter((id) => (ctx.legendmod.indexedCells[Number(id)] as SplitCell)._lmNoSplit === false).join(',');
        for (let id = 1; id <= 14; id++) owner.playerCellIDs.push(id);
        ctx.R.markSplitPrediction(owner);
        const first = marks();
        /* the list read in another order with a new cell: the spawn order stays, the new cell is last; one splits */
        owner.playerCellIDs = [15].concat(owner.playerCellIDs.slice().reverse());
        ctx.R.markSplitPrediction(owner);
        const second = marks(), ord = (owner._lmSplitOrd || []).join(',');
        /* cells 1 and 2 gone: three split (16 - 13) */
        owner.playerCellIDs = owner.playerCellIDs.filter((id) => id > 2);
        delete ctx.legendmod.indexedCells[1]; delete ctx.legendmod.indexedCells[2];
        ctx.R.markSplitPrediction(owner);
        const third = marks();
        check('split prediction (markSplitPrediction): 14 cells: 2 and 3 split (1 is below mass 35); a new cell and another order: only 2, the spawn order kept; cells 1 and 2 gone: 3, 4 and 5',
            first === '2,3' && second === '2' && ord === '1,2,3,4,5,6,7,8,9,10,11,12,13,14,15' && third === '3,4,5',
            [first, second, ord, third].join(' / '));
    }
}

/* quick respawn (Y, the pad's Y and the phone button: application.quickResp) with multibox units
 * open: only the player you control spawns again (a dead unit: its respawn(); the dead main
 * player: Play), the units stay. It reconnected the main socket, a connection-level flush that
 * closed every unit. Without units it reconnects as before. */
if (groups.on()) {
    const fns = ['function getActiveSpect(', 'function lmActiveUnit('].map((m) => block(v4, m));
    const meths = ['        quickResp() {', '        _lmPlayButton(sel) {', '        _lmTriggerMenuPlay() {', '        _lmQuickAudit(r, outcome, detail) {', '        _lmQuickValid(r) {', '        _lmQuickAlive(r) {', '        _lmQuickReady(r) {', '        _lmClearSpawnDispatch(lm) {', '        _lmQuickDispatchPlayOnce(r) {', '        _lmQuickFinish(r, result, why) {', '        _lmQuickStartFor(reason, target, socket, sourceUrl) {', '        _lmQuickStart(r) {', '        _lmQuickPump(r) {', '        _lmQuickCancel(why) {', '        _lmQuickWake(conn) {', '        _lmQuickOnConnect(conn, seq, url) {', '        _lmQuickOnSocket(conn, seq, sock) {', '        _lmQuickNotifySpawn(conn) {', '        _lmQuickAuthPending(conn) {'].map((m) => block(v4, m));
    /* the menu: one enabled guest Play button (_lmTriggerMenuPlay presses only a real, enabled one) */
    const playDoc = 'var __playBtn = { disabled: false, closest() { return null; }, classList: { contains() { return false; } }, style: {} };\n' +
        'var document = window.document = { getElementById() { return null; }, querySelectorAll(s) { return s === ".btn-play-guest" ? [__playBtn] : []; } };\n';
    if (fns.concat(meths).some((f) => !f)) check('quick respawn code found', false);
    else {
        const run = (o: { mainAlive: boolean; focus: number | null; units?: Array<{ number: number; active?: boolean; player?: boolean; slotId?: number; _lmCtlSeq?: number }>; room?: boolean; session?: string; card?: boolean; cancel?: boolean }) => {
            const log: string[] = [];
            let clock = 10000, tid = 1;
            const timers = new Map<number, { f: () => void; ms: number | undefined }>();
            interface QrCtx extends vm.Context {
                window: QrCtx;
                clicks: number;
                log: string[];
                setTimeout: (f: () => void, ms?: number) => number;
                clearTimeout: (id: number) => void;
                spects: Array<Record<string, unknown>>;
                legendmod: { play: boolean; _connectSeq: number; _lmConnState: number; socket: { readyState: number; OPEN: number }; _lmSpawnReady(): boolean };
                application: { ws: string; quickResp(): void };
                multiboxPlayerEnabled: number | null;
                _lmIsRoomUrl?: (u: string) => boolean;
                _lmRoomOpen?: (t: string) => void;
                lmSessionType?: () => string;
                LMPractice?: { on: boolean; restart(): void };
            }
            const ctx = { console, clicks: 0, Date: { now: () => clock } } as unknown as QrCtx;
            ctx.window = ctx;
            vm.createContext(ctx);
            vm.runInContext(playDoc + 'var spects = window.spects = [];\n' + fns.join('\n') +
                '\nvar defaultmapsettings = { quickResp: true };\nvar ogario, legendmod;\n' +
                'var $ = function (s) { return { length: 1, 0: { disabled: false, closest() { return null; } }, is() { return false; }, filter(fn) { return fn.call(this[0], 0, this[0]) ? this : { length: 0, filter() { return this; }, first() { return this; }, click() { } }; }, first() { return this; }, click() { window.clicks++; window.log.push("playClick"); } }; };\n' +
                'var application = window.application = { ws: "wss://x", hideMenu() { }, gameServerConnect(u) { window.log.push("reconnect " + u); var lm = window.legendmod; var seq = ++lm._connectSeq; lm.play = false; lm.socket = { readyState: 0, OPEN: 1 }; this._lmQuickOnConnect(lm, seq, u); this._lmQuickOnSocket(lm, seq, lm.socket); lm.socket.readyState = 1; this._lmQuickWake(lm); },\n' + meths.join(',\n') + '};', ctx);
            ctx.log = log;
            ctx.setTimeout = (f: () => void, ms?: number) => { const id = tid++; timers.set(id, { f, ms }); return id; };
            ctx.clearTimeout = (id: number) => { timers.delete(id); };
            ctx.legendmod = {
                play: o.mainAlive,
                _connectSeq: 1,
                _lmConnState: 2,
                socket: { readyState: 1, OPEN: 1 },
                _lmSpawnReady() { return !!this.socket && this.socket.readyState === 1; }
            };
            if (o.card) (ctx.legendmod as unknown as Record<string, unknown>)['_lmGameOverCard'] = { retire() { log.push('cardRetired'); } };
            vm.runInContext('ogario = legendmod = window.legendmod;', ctx);
            (o.units || []).forEach((u) => ctx.spects.push(Object.assign({ player: true, active: true, socket: {}, playerCellIDs: [], respawn(this: { number: number }) { log.push('respawn ' + this.number); },
                rejoin(this: { number: number }) { log.push('rejoin ' + this.number); return true; } }, u)));
            ctx.multiboxPlayerEnabled = o.focus || null;
            if (o.room) {
                ctx.application.ws = 'wss://el.example/el-room/ABCDEF?t=spent';
                ctx._lmIsRoomUrl = (u: string) => typeof u === 'string' && u.indexOf('/el-room/') !== -1;
                ctx._lmRoomOpen = (t: string) => { log.push('room ' + t); };
            }
            if (o.session) {
                ctx.lmSessionType = () => o.session!;
                ctx.LMPractice = { on: o.session === 'practice', restart() { log.push('practice restart'); } };
            }
            ctx.application.quickResp();
            /* #270 RESP-09: Quick Respawn turned off while its request waits */
            if (o.cancel) vm.runInContext('defaultmapsettings.quickResp = false; application.showMenu = function () { window.log.push("showMenu"); }; if (application._lmQuickReq) application._lmQuickPump(application._lmQuickReq);', ctx);
            return { log: log.join(), units: ctx.spects.length, play: ctx.legendmod.play };
        };
        /* #270 RESP-02: an accepted Quick Respawn retires the Game Over card of the life it replaces, before its Play
         * (showSessionStats opens none while it runs) */
        const qrCard = run({ mainAlive: false, focus: null, card: true });
        check('#270 RESP-02: Quick Respawn of the dead main player retires its open Game Over card before Play', qrCard.log === 'cardRetired,playClick', qrCard.log);
        /* #270 RESP-10: auto-respawn puts the death menu off (and retires the card) only after its Play was really pressed;
         * none pressed (no enabled Play button): no wait, the manual death menu comes at once */
        const arSrc = [block(v4, '        autoResp() {'), block(v4, '        _lmAutoRespawnDue() {')].join(',\n');
        const arRun = (press: boolean): string => {
            const c: Record<string, unknown> = { defaultmapsettings: { autoResp: true }, awaited: 0, cardRetired: 0, press };
            c['window'] = c;
            vm.createContext(c);
            vm.runInContext('var legendmod = window.legendmod = { _lmGameOverCard: { retire() { window.cardRetired++; } } };\n' +
                'var application = { setAutoResp() { }, _lmMenuAwaitRespawn() { window.awaited++; }, _lmTriggerMenuPlay() { return window.press; },\n' + arSrc + '\n};\napplication.autoResp();', c);
            return c['awaited'] + '/' + c['cardRetired'];
        };
        const arPressed = arRun(true), arNone = arRun(false);
        check('#270 RESP-10: auto-respawn waits for the respawn (menu put off, card retired) only after a Play really pressed; none pressed: no wait',
            arPressed === '1/1' && arNone === '0/0', JSON.stringify({ arPressed, arNone }));
        const qrOff = run({ mainAlive: false, focus: null, cancel: true });
        check('#270 RESP-09: Quick Respawn turned off while its request waits gives the dead player the menu back (it was hidden at the press)', qrOff.log === 'playClick,showMenu', qrOff.log);
        let r = run({ mainAlive: true, focus: 2, units: [{ number: 2, active: false }, { number: 3 }] });
        check('quick respawn, a dead unit selected: only that unit respawns, no reconnect, the units stay', r.log === 'respawn 2' && r.units === 2 && r.play === true, r.log);
        r = run({ mainAlive: false, focus: null, units: [{ number: 2 }] });
        check('quick respawn, the dead main player selected: Play (playClick), no reconnect, the unit stays', r.log === 'playClick' && r.units === 1, r.log);
        r = run({ mainAlive: true, focus: 2, units: [{ number: 2 }] });
        check('quick respawn, the selected unit alive, P1 alive: that unit rejoins (no reconnect of everything, P1 untouched)', r.log === 'rejoin 2' && r.units === 1 && r.play === true, r.log);
        r = run({ mainAlive: true, focus: null, units: [{ number: 2, active: false }] });
        check('MB-RESPAWN: quick respawn, P1 controlled and alive, P2 dead: P2 rejoins (no P1 Play, no reconnect)', r.log === 'rejoin 2' && r.units === 1 && r.play === true, r.log);
        r = run({ mainAlive: true, focus: null, units: [{ number: 2 }] });
        check('MB-RESPAWN: quick respawn, P1 controlled and alive, P2 alive: P2 rejoins, P1 untouched', r.log === 'rejoin 2' && r.play === true, r.log);
        r = run({ mainAlive: true, focus: null, units: [{ number: 2, slotId: 2, _lmCtlSeq: 3 }, { number: 3, slotId: 3, _lmCtlSeq: 7 }, { number: 4, slotId: 4 }] });
        check('MB-RESPAWN: ... several units: only the one controlled most recently (P3) rejoins', r.log === 'rejoin 3', r.log);
        r = run({ mainAlive: true, focus: null, units: [{ number: 3, slotId: 3 }, { number: 2, slotId: 2, active: false }] });
        check('MB-RESPAWN: ... none controlled yet: only the lowest slot (P2) rejoins', r.log === 'rejoin 2', r.log);
        r = run({ mainAlive: false, focus: 2, units: [{ number: 2 }] });
        check('MB-RESPAWN: ... P1 dead, the controlled unit alive: nothing', r.log === '' && r.play === false, r.log);
        r = run({ mainAlive: true, focus: null, units: [{ number: 2, player: false }] });
        check('quick respawn without units (a spectator only): reconnects and plays once ready', r.log === 'reconnect wss://x,playClick' && r.play === false, r.log);
        r = run({ mainAlive: false, focus: null, room: true });
        check('quick respawn in a private room, dead: Play on the same connection (no reconnect with the spent ticket)', r.log === 'playClick', r.log);
        r = run({ mainAlive: true, focus: null, room: true });
        check('quick respawn in a private room, alive: the room window (Rejoin), no reconnect', r.log === 'room rejoin' && r.play === true, r.log);
        /* Practice and replays: application.ws is still the real server before them, the reconnect
         * ended the session for Play there */
        r = run({ mainAlive: false, focus: null, session: 'practice' });
        check('quick respawn in Practice, dead: the run starts again, no reconnect to the server before it', r.log === 'practice restart', r.log);
        r = run({ mainAlive: true, focus: null, session: 'practice', units: [{ number: 2 }] });
        check('quick respawn in Practice, alive (units open): the run starts again, no reconnect, no unit respawn', r.log === 'practice restart' && r.units === 1, r.log);
        r = run({ mainAlive: false, focus: null, session: 'replay' });
        check('quick respawn in a replay: nothing (no reconnect, no Play)', r.log === '' && r.play === false, r.log);
        /* #106 Section 5 Quick Respawn scheduler & Multibox safety guarantees */
        {
            interface SchedCtx extends vm.Context {
                window: SchedCtx;
                clicks: number;
                log: string[];
                __cnt: Record<string, number>;
                __onClick?: () => void;
                __onConn?: (u: string) => void;
                setTimeout: (f: () => void, ms?: number) => number;
                clearTimeout: (id: number) => void;
                spects: Array<Record<string, unknown>>;
                multiboxPlayerEnabled: number | null;
                defaultmapsettings: { quickResp?: boolean | undefined; autoResp?: boolean | undefined; mbAutoRespawn?: boolean | undefined };
                legendmod: {
                    play: boolean;
                    ws: string;
                    _connectSeq: number;
                    _lmLife: number;
                    _lmConnState: number | string;
                    connectionIntegrity: boolean;
                    clientKey: number;
                    socket: { readyState: number; OPEN: number };
                    isSpectateEnabled?: boolean;
                    _lmLastSpawnDispatch?: { kind: string };
                    _lmSpawnReady(): boolean;
                };
                _lmEvReplayOn: boolean;
                _lmReplayQuiet: boolean;
                _sess: string;
                lmSessionType: () => string;
                application: {
                    quickResp(): void;
                    autoResp(): void;
                    _lmQuickReq?: unknown;
                    _lmQuickOnConnect(lm: unknown, seq: number, u: string): void;
                    _lmQuickOnSocket(lm: unknown, seq: number, s: unknown): void;
                    _lmQuickWake(lm: unknown): void;
                    _lmQuickNotifySpawn(lm: unknown): void;
                    _lmQuickAuthPending(lm: unknown): ((ok: boolean) => void) | null;
                };
            }
            const makeSched = (o?: { mainAlive?: boolean; seq?: number; life?: number; connState?: number | string; integrity?: boolean; clientKey?: number; socket?: { readyState: number; OPEN: number } }) => {
                o = o || {};
                const log: string[] = [], counters: Record<string, number> = {};
                let clock = 10000, tid = 1;
                const timers = new Map<number, { f: () => void; ms: number | undefined; at: number }>();
                const ctx = { console, toastr: {}, clicks: 0, Date: { now: () => clock } } as unknown as SchedCtx;
                ctx.window = ctx;
                vm.createContext(ctx);
                const ar = [block(v4, '        autoResp() {'), block(v4, '        _lmAutoRespawnDue() {')].every(Boolean) ? [block(v4, '        autoResp() {'), block(v4, '        _lmAutoRespawnDue() {')].join(',\n') : '';
                vm.runInContext(v4.slice(a, b) + '\n' + playDoc + fns.join('\n') +
                    '\nvar lmCounters = window.lmCounters = { inc(k) { window.__cnt[k] = (window.__cnt[k] || 0) + 1; } };' +
                    '\nvar defaultmapsettings = window.defaultmapsettings = { quickResp: true, autoResp: true };\nvar ogario, legendmod;\n' +
                    'var $ = function (s) { return { length: 1, 0: { disabled: false, closest() { return null; } }, is() { return false; }, stop() { return this; }, hide() { return this; }, filter(fn) { return fn.call(this[0], 0, this[0]) ? this : { length: 0, filter() { return this; }, first() { return this; }, click() { } }; }, first() { return this; }, click() { window.clicks++; window.log.push("playClick"); if (window.__onClick) window.__onClick(); } }; };\n' +
                    'var application = window.application = { ws: "wss://arena-a", hideMenu() { window.log.push("hideMenu"); }, showMenu(m) { window.log.push("showMenu " + m); }, unlockButtons() { window.log.push("unlock"); }, setAutoResp() { window.log.push("setAutoResp"); }, _lmMenuAwaitRespawn(hide) { if (hide) $("#overlays").stop().hide(); }, gameServerConnect(u) { window.log.push("reconnect " + u); if (window.__onConn) window.__onConn(u); }, ' +
                    [ar, ...meths].filter(Boolean).join(',\n') + '};', ctx);
                ctx.log = log; ctx.__cnt = counters;
                ctx.setTimeout = (f: () => void, ms?: number) => { const id = tid++; timers.set(id, { f, ms, at: clock + (ms || 0) }); return id; };
                ctx.clearTimeout = (id: number) => { timers.delete(id); };
                ctx.legendmod = {
                    play: !!o.mainAlive,
                    ws: 'wss://arena-a',
                    _connectSeq: o.seq || 1,
                    _lmLife: o.life || 0,
                    _lmConnState: o.connState || 2,
                    connectionIntegrity: !!o.integrity,
                    clientKey: o.clientKey || 0,
                    socket: o.socket === undefined ? { readyState: 1, OPEN: 1 } : o.socket,
                    _lmSpawnReady() {
                        if (ctx._sess === 'replay' || ctx._lmEvReplayOn || ctx._lmReplayQuiet) return false;
                        return !!this.socket && this.socket.readyState === 1 && (!this.connectionIntegrity || !!this.clientKey);
                    }
                };
                ctx._lmEvReplayOn = false; ctx._lmReplayQuiet = false; ctx._sess = '';
                ctx.lmSessionType = () => ctx._sess;
                vm.runInContext('ogario = legendmod = window.legendmod;', ctx);
                const advance = (ms: number): void => {
                    clock += ms;
                    for (const [id, t] of [...timers.entries()]) {
                        if (t.at <= clock && timers.has(id)) { timers.delete(id); t.f(); }
                    }
                };
                return { ctx, log, counters, timers, advance, clockNow: () => clock, setClock: (v: number) => { clock = v; } };
            };
            /* 1 & 2. solo dead same-socket once + dedup + ACK completion */
            {
                const s = makeSched({ mainAlive: false, seq: 3, life: 1 });
                s.ctx.__onClick = () => { s.ctx.legendmod._lmLastSpawnDispatch = { kind: 'sent' }; };
                s.ctx.application.quickResp();
                s.ctx.application.quickResp();
                const clicks1 = s.ctx.clicks;
                s.ctx.legendmod.play = true; s.ctx.legendmod._lmLife = 2;
                s.ctx.application._lmQuickNotifySpawn(s.ctx.legendmod);
                check('#106 1/7. solo dead on open socket: single Play on same socket, re-press deduplicated, spawn ACK ends request',
                    clicks1 === 1 && s.log.every(x => !x.startsWith('reconnect')) && s.counters['quickRespSpawned'] === 1 && !s.ctx.application._lmQuickReq,
                    JSON.stringify({ clicks1, log: s.log, cnt: s.counters }));
            }
            /* 3 & 4. delayed handshake >500ms & >2s (no 500ms spam) + _connectSeq binding across identical URL */
            {
                const s = makeSched({ mainAlive: true, seq: 1, life: 2, integrity: true, clientKey: 7 });
                const sock2 = { readyState: 0, OPEN: 1 };
                s.ctx.__onConn = (u) => {
                    const lm = s.ctx.legendmod, seq2 = ++lm._connectSeq;
                    lm.play = false; lm.clientKey = 0; lm.socket = sock2; lm.ws = u;
                    s.ctx.application._lmQuickOnConnect(lm, seq2, u);
                    s.ctx.application._lmQuickOnSocket(lm, seq2, sock2);
                    /* stale wake from old generation (seq=1) on identical URL does nothing */
                    s.ctx.application._lmQuickOnSocket(lm, 1, { readyState: 1, OPEN: 1 });
                };
                s.ctx.__onClick = () => { s.ctx.legendmod._lmLastSpawnDispatch = { kind: 'sent' }; };
                s.ctx.application.quickResp();
                s.advance(500); s.advance(500); s.advance(1100);
                const zeroBeforeReady = s.ctx.clicks === 0;
                sock2.readyState = 1; s.ctx.legendmod.clientKey = 99;
                s.ctx.application._lmQuickWake(s.ctx.legendmod);
                check('#106 2/3. solo alive planned reconnect: ignores stale seq on same URL, waits >2s for key with 0 spam, clicks once when ready',
                    zeroBeforeReady && s.ctx.clicks === 1 && s.log.filter(x => x.startsWith('reconnect')).length === 1,
                    JSON.stringify({ zeroBeforeReady, clicks: s.ctx.clicks, log: s.log }));
            }
            /* 5. stale cancellation across alive / new-life / new-socket / same-URL new-gen / spectate / quickResp=false / practice / replay */
            {
                const cases: Array<[string, (c: SchedCtx) => void]> = [
                    ['alive', (c) => { c.legendmod.play = true; c.legendmod._lmLife = 1; }],
                    ['new-life', (c) => { c.legendmod._lmLife = 2; c.legendmod.play = true; }],
                    ['new-socket', (c) => { c.legendmod.socket = { readyState: 1, OPEN: 1 }; }],
                    ['same-url-new-gen', (c) => { c.legendmod._connectSeq = 9; }],
                    ['spectate', (c) => { c.legendmod.isSpectateEnabled = true; }],
                    ['disabled', (c) => { c.defaultmapsettings.quickResp = false; }],
                    ['practice', (c) => { c._sess = 'practice'; }],
                    ['replay', (c) => { c._sess = 'replay'; }]
                ];
                let okAll = true;
                const whyBad: string[] = [];
                for (const [label, mutate] of cases) {
                    const s = makeSched({ mainAlive: false, seq: 5, life: 0, socket: { readyState: 0, OPEN: 1 } });
                    s.ctx.application.quickResp();
                    mutate(s.ctx);
                    s.ctx.legendmod.socket.readyState = 1;
                    s.ctx.application._lmQuickWake(s.ctx.legendmod);
                    s.advance(200);
                    if (s.ctx.clicks !== 0 || !!s.ctx.application._lmQuickReq) {
                        okAll = false; whyBad.push(label + ':' + s.ctx.clicks);
                    }
                }
                check('#106 5. stale Quick Respawn request cancelled across alive, new-life, new-socket, same-URL new-gen, spectate, quickResp=false, practice, replay',
                    okAll, whyBad.join());
            }
            /* s5 test 8: Full Map on (a tile: a spectator unit), P1 dead on its healthy socket: Play once on
             * that socket, no reconnect (the connection-level flush that closed the tiles), the tile stays */
            {
                const s = makeSched({ mainAlive: false, seq: 2, life: 1 });
                const tile = { number: 16, player: false, active: true };
                s.ctx.spects.push(tile);
                s.ctx.__onClick = () => { s.ctx.legendmod._lmLastSpawnDispatch = { kind: 'sent' }; };
                s.ctx.application.quickResp();
                s.ctx.legendmod.play = true; s.ctx.legendmod._lmLife = 2;
                s.ctx.application._lmQuickNotifySpawn(s.ctx.legendmod);
                check('#106 s5 8. Full Map on, P1 dead on the same socket: one Play, no reconnect, the Full Map tile stays',
                    s.ctx.clicks === 1 && !s.log.some((x) => x.startsWith('reconnect')) && s.ctx.spects.length === 1 && s.ctx.spects[0] === tile && s.counters['quickRespSpawned'] === 1,
                    JSON.stringify({ clicks: s.ctx.clicks, log: s.log, spects: s.ctx.spects.length }));
            }
            /* 6. 15s deadline recovery unlocks buttons & shows menu, with the reason (s2.3) translated */
            type ToastEnv = SchedCtx & { toastr: { warning?: (t: string) => void }; lmT?: (k: string) => string; lmMbUnits?: () => unknown[]; lmMbLiving?: () => boolean };
            const toasts = (c: SchedCtx): string[] => {
                const t: string[] = [], tc = c as ToastEnv;
                tc.toastr.warning = (x: string) => { t.push(x); };
                tc.lmT = (k: string) => 'T:' + k;
                return t;
            };
            {
                const s = makeSched({ mainAlive: false, seq: 1, socket: { readyState: 0, OPEN: 1 } });
                const shown = toasts(s.ctx);
                s.ctx.application.quickResp();
                s.advance(16000);
                check('#106 6. 15s Quick Respawn timeout finishes failed, unlocks buttons, and restores menu',
                    s.ctx.clicks === 0 && s.counters['quickRespFailed'] === 1 && !s.ctx.application._lmQuickReq &&
                    s.log.includes('unlock') && s.log.includes('showMenu 0'),
                    JSON.stringify({ clicks: s.ctx.clicks, cnt: s.counters, log: s.log }));
                check('#106 s2.3. the failed Quick Respawn says why in the player language (no spawn in time)', shown.join() === 'T:game1.qresp.timeout', shown.join());
                const s2 = makeSched({ mainAlive: false, seq: 1, connState: 'gave-up', socket: { readyState: 0, OPEN: 1 } });
                const shown2 = toasts(s2.ctx);
                s2.ctx.application.quickResp();
                s2.ctx.legendmod.socket.readyState = 3;
                s2.advance(200);
                check('#106 s2.3. ... the connection gave up: "not connected", the menu back', shown2.join() === 'T:game1.qresp.noConnection' && s2.log.includes('showMenu 0'), shown2.join() + ' ' + s2.log.join());
                const s3 = makeSched({ mainAlive: false, seq: 1, socket: { readyState: 0, OPEN: 1 } });
                const shown3 = toasts(s3.ctx);
                s3.ctx.application.quickResp();
                (s3.ctx as ToastEnv).lmMbUnits = () => [{}];
                (s3.ctx as ToastEnv).lmMbLiving = () => true;
                s3.advance(16000);
                check('#106 s2.3. ... a multibox unit alive meanwhile: no menu and no message over it', s3.counters['quickRespFailed'] === 1 && shown3.length === 0 && !s3.log.includes('showMenu 0'), shown3.join() + ' ' + s3.log.join());
            }
            /* s2.1 / s2.2: a captcha the server asks for after the Play went out takes the request
             * (auth-pending): no Play again, no 15 s deadline back to the menu mid-captcha; its answer,
             * checked against the request id, hands it back (token: wait for the spawn) or fails it */
            {
                const s = makeSched({ mainAlive: false, seq: 1, life: 1 });
                s.ctx.__onClick = () => { s.ctx.legendmod._lmLastSpawnDispatch = { kind: 'sent' }; };
                s.ctx.application.quickResp();
                const lm = s.ctx.legendmod, app = s.ctx.application;
                const doneA = app._lmQuickAuthPending(lm);
                const notOther = app._lmQuickAuthPending({}) === null;
                s.advance(20000);
                app.quickResp();
                s.advance(1000);
                const held = !!doneA && notOther && s.ctx.clicks === 1 && !!app._lmQuickReq && !s.counters['quickRespFailed'] && !s.log.includes('showMenu 0');
                doneA!(true);
                s.advance(1000);
                const back = !!app._lmQuickReq && s.ctx.clicks === 1;
                lm.play = true; lm._lmLife = 2;
                app._lmQuickNotifySpawn(lm);
                const spawned = s.counters['quickRespSpawned'] === 1 && !app._lmQuickReq;
                /* the next life: a new request; the old answer (another id) does nothing to it */
                lm.play = false;
                app.quickResp();
                const doneB = app._lmQuickAuthPending(lm);
                doneA!(false);
                const idOk = !!app._lmQuickReq && !s.counters['quickRespFailed'] && s.ctx.clicks === 2;
                const lmA = lm as unknown as { _lmCaptchaDone?: ((ok: boolean) => void) | null };
                lmA._lmCaptchaDone = doneB;
                doneB!(false);
                const failed = s.counters['quickRespFailed'] === 1 && !app._lmQuickReq && s.log.includes('showMenu 0') && s.ctx.clicks === 2 && lmA._lmCaptchaDone === null;
                check('#106 s2.1/s2.2 auth-pending: a captcha after Play holds the request (no second Play, no deadline menu at 20 s), its token hands it back to wait for the spawn, an old answer is ignored, a failed captcha fails it with the menu back',
                    held && back && spawned && idOk && failed, JSON.stringify({ held, back, spawned, idOk, failed, clicks: s.ctx.clicks, cnt: s.counters, log: s.log }));
            }
            /* QR-05 / s2.1: Play goes through one real, enabled menu button only: a disabled one is never
             * pressed (no jQuery click on every match chosen by :visible), the play gate is waited for,
             * and without a menu button master.setNick and application.onPlay run once each */
            {
                type PlayEnv = SchedCtx & { __playBtn: { disabled: boolean }; lmPlayGate?: () => string; master?: { setNick(): boolean }; document: { querySelectorAll(s: string): unknown[] } };
                const s1 = makeSched({ mainAlive: false, seq: 1 });
                const c1 = s1.ctx as PlayEnv;
                c1.__playBtn.disabled = true;
                c1.application.quickResp();
                const disabledOk = c1.clicks === 0 && s1.counters['quickRespFailed'] === 1 && s1.log.includes('showMenu 0');
                const s2 = makeSched({ mainAlive: false, seq: 1 });
                const c2 = s2.ctx as PlayEnv;
                let gate = 'stalled';
                c2.lmPlayGate = () => gate;
                c2.__onClick = () => { c2.legendmod._lmLastSpawnDispatch = { kind: 'sent' }; };
                c2.application.quickResp();
                s2.advance(200); s2.advance(200);
                const heldOk = c2.clicks === 0 && !!c2.application._lmQuickReq;
                gate = '';
                s2.advance(200);
                const gateOk = heldOk && c2.clicks === 1;
                const s3 = makeSched({ mainAlive: false, seq: 1 });
                const c3 = s3.ctx as PlayEnv;
                let nicks = 0, plays = 0;
                c3.document.querySelectorAll = () => [];
                c3.master = { setNick() { nicks++; c3.legendmod._lmLastSpawnDispatch = { kind: 'sent' }; return true; } };
                (c3.application as unknown as { onPlay(): void }).onPlay = () => { plays++; };
                c3.application.quickResp();
                s3.advance(1100);
                const masterOk = c3.clicks === 0 && nicks === 1 && plays === 1;
                check('#106 QR-05. one real enabled Play button only: a disabled one is never pressed (failed, menu back), the play gate holds Play until it opens, no menu button: master.setNick and onPlay once each',
                    disabledOk && gateOk && masterOk, JSON.stringify({ disabledOk, heldOk, gateOk, masterOk, nicks, plays, l1: s1.log }));
            }
            /* #136 DEP-06 (LM-R01): the real play gate (lmPlayBlockReason, lmMenuPlayReason, lmPlayGate) with
             * Quick Respawn. P1 dead on its current, open, spawn-ready agar.io socket whose world updates
             * stopped (> 3 s) while its other traffic goes on: the menu's Play is enabled there, and Quick
             * Respawn presses it once at once (it waited for a world update the server may send only after a
             * spawn, until its 15 s deadline). A silent socket, an older connection's diagnostics or a socket
             * not ready to spawn still hold it; the gate's return stays 'stalled' (its diagnostics); one
             * Play per request, none again while its spawn is awaited */
            {
                type GateLm = SchedCtx['legendmod'] & { serverType: string; gameMode: string; _lmND: { live: boolean; t0: number; hidden: boolean; visAt: number; msgAt: number; wMsgAt: number; seq: number } };
                type GateEnv = SchedCtx & { __playBtn: { disabled: boolean }; performance: { now(): number }; lmT(k: string): string; lmPlayGate(f?: boolean): string };
                const gateSrc = ['function lmPlayBlockReason(', 'function lmMenuPlayReason(', 'function lmPlayGate('].map((m) => block(v4, m));
                if (gateSrc.some((f) => !f)) check('#136 DEP-06 the play gate code found', false);
                else {
                    const mk = (o: { msgAge: number; seq?: number; integrity?: boolean }) => {
                        const s = makeSched({ mainAlive: false, seq: 3, life: 1, integrity: !!o.integrity, connState: 'open' });
                        const c = s.ctx as GateEnv, lm = c.legendmod as GateLm;
                        c.performance = { now: () => s.clockNow() };
                        c.lmT = (k: string) => k;
                        c['console'] = Object.assign(Object.create(console) as Console, { log() { } });
                        lm.serverType = 'agario'; lm.gameMode = ':ffa';
                        const now = s.clockNow();
                        lm._lmND = { live: true, t0: now - 20000, hidden: false, visAt: 0, msgAt: now - o.msgAge, wMsgAt: now - 4000, seq: o.seq || 3 };
                        vm.runInContext(gateSrc.slice(0, 2).join('\n') + '\nvar _lmPlayOff = null;\n' + gateSrc[2] +
                            '\n__playBtn.attrs = {}; __playBtn.setAttribute = function (k, v) { this.attrs[k] = v; }; __playBtn.removeAttribute = function (k) { delete this.attrs[k]; }; __playBtn.hasAttribute = function (k) { return k in this.attrs; };' +
                            '\nvar __$ = $; $ = function (s) { var o = __$(s); o.each = function (f) { f.call(window.__playBtn); }; o.closest = function () { return { length: 0 }; }; return o; };', c);
                        c.__onClick = () => { lm._lmLastSpawnDispatch = { kind: 'sent' }; };
                        /* the server's control traffic (pings) every 150 ms: the last message stays fresh */
                        const tick = (ms: number, traffic: boolean): void => { for (let t = 0; t < ms; t += 150) { s.advance(150); if (traffic) lm._lmND.msgAt = s.clockNow() - 50; } };
                        return { s, c, lm, tick };
                    };
                    /* the reproduction: world stalled, traffic current, dead, spawn-ready */
                    const a = mk({ msgAge: 100 });
                    const menuOn = a.c.lmPlayGate(true) === 'stalled' && a.c.__playBtn.disabled === false;
                    a.c.application.quickResp();
                    const pressedAtOnce = a.c.clicks === 1;
                    a.tick(5000, true);
                    const onePlay = a.c.clicks === 1 && !!a.c.application._lmQuickReq && !a.s.counters['quickRespFailed'];
                    a.lm.play = true; a.lm._lmLife = 2;
                    a.c.application._lmQuickNotifySpawn(a.lm);
                    const spawned = a.s.counters['quickRespSpawned'] === 1 && !a.c.application._lmQuickReq && a.c.clicks === 1;
                    const strictKept = a.c.lmPlayGate(false) === 'stalled';
                    /* a silent socket (no message for 3.5 s): held, the strict reason; its next message
                     * lets the one Play go within one 150 ms step of the bounded wait */
                    const b = mk({ msgAge: 3500 });
                    b.c.application.quickResp();
                    b.tick(1500, false);
                    const silentHeld = b.c.clicks === 0 && !!b.c.application._lmQuickReq && b.c.__playBtn.disabled === true;
                    b.lm._lmND.msgAt = b.s.clockNow();
                    b.s.advance(150);
                    const silentThenOnce = b.c.clicks === 1;
                    b.tick(3000, true);
                    const silentOne = b.c.clicks === 1;
                    /* an older connection's diagnostics: held until the 15 s deadline, then the menu */
                    const d = mk({ msgAge: 100, seq: 2 });
                    d.c.application.quickResp();
                    d.tick(16000, true);
                    const staleHeld = d.c.clicks === 0 && d.s.counters['quickRespFailed'] === 1 && !d.c.application._lmQuickReq;
                    /* not ready to spawn (no 241 key): held; the key and its connectionKeyed wake press once */
                    const e = mk({ msgAge: 100, integrity: true });
                    e.c.application.quickResp();
                    e.tick(1500, true);
                    const unreadyHeld = e.c.clicks === 0 && !!e.c.application._lmQuickReq;
                    e.lm.clientKey = 99;
                    e.c.application._lmQuickWake(e.lm);
                    const keyedOnce = e.c.clicks === 1;
                    check('#136 DEP-06 Quick Respawn, P1 dead on a working socket whose world updates stalled: one Play at once (as the menu allows), none again before the spawn, completed by the spawn; the gate stays strict (stalled)',
                        menuOn && pressedAtOnce && onePlay && spawned && strictKept, JSON.stringify({ menuOn, pressedAtOnce, onePlay, spawned, strictKept, clicks: a.c.clicks, cnt: a.s.counters, log: a.s.log }));
                    check('#136 DEP-06 ... a silent socket holds it until its next message (one Play then), an older connection\'s diagnostics hold it to the deadline, a socket without its key holds it until connectionKeyed',
                        silentHeld && silentThenOnce && silentOne && staleHeld && unreadyHeld && keyedOnce, JSON.stringify({ silentHeld, silentThenOnce, silentOne, staleHeld, unreadyHeld, keyedOnce }));
                }
            }
            /* s5 test 7: the real Play handlers behind the one button press: master-client's direct
             * .btn-play / .btn-play-guest click handler (master.setNick: login, the nick cut to 15,
             * core.sendNick) and app-menu's delegated .btn-play-guest handler (application.onPlay) run
             * once each; a toast reusing the class is never pressed; a captcha after it (auth-pending)
             * presses nothing again, also when Quick Respawn is pressed again */
            {
                const mSrc = read(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'master', 'master-client.js'));
                const cfgSrc = read(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'master', 'master-config.js'));
                /* setNick up to its end (a commented-out line in it holds a '{', so not block()) */
                const nickAt = mSrc.indexOf('        setNick() {'), nickEnd = nickAt < 0 ? -1 : mSrc.indexOf('\n        },\n', nickAt);
                const setNickSrc = nickEnd < 0 ? null : mSrc.slice(nickAt, nickEnd + 10), loginSrc = block(mSrc, '        login() {'), fancySrc = block(cfgSrc, 'function fancyCount2(');
                const masterBind = block(mSrc, '$(".btn-play, .btn-play-guest").on("click", function (result) {');
                const appAt = v4.indexOf('var onPlayClick = function ');
                const appFn = appAt < 0 ? null : block(v4.slice(v4.indexOf('function () {', appAt)), 'function () {');
                const appBind = appFn && '$(document).on("click", ".btn-play-guest", ' + appFn;
                if (!setNickSrc || !loginSrc || !fancySrc || !masterBind || !appBind) check('#106 s5 7. the real Play handlers found', false);
                else {
                    let clock = 10000;
                    const timers = new Map<number, { f: () => void; at: number }>();
                    let tid = 1;
                    interface PlayCtx extends vm.Context {
                        window: PlayCtx; __log: string[]; __nick: string;
                        setTimeout(f: () => void, ms?: number): number; clearTimeout(id: number): void;
                        legendmod: { play: boolean; _connectSeq: number; _lmLife: number; socket: { readyState: number; OPEN: number }; _lmLastSpawnDispatch?: { kind: string } | null; _lmSpawnReady(): boolean };
                        application: { quickResp(): void; _lmQuickReq?: unknown; _lmQuickAuthPending(c: unknown): ((ok: boolean) => void) | null };
                    }
                    const pc = { console, Date: { now: () => clock }, __log: [], __nick: 'ABCDEFGHIJKLMNOPQRST' } as unknown as PlayCtx;
                    pc.window = pc;
                    pc.setTimeout = (f: () => void, ms?: number) => { const id = tid++; timers.set(id, { f, at: clock + (ms || 0) }); return id; };
                    pc.clearTimeout = (id: number) => { timers.delete(id); };
                    vm.createContext(pc);
                    vm.runInContext(fns.join('\n') + '\n' + fancySrc + '\n' +
                        'var spects = window.spects = [], defaultmapsettings = { quickResp: true }, self = window, __direct = [], __deleg = [];\n' +
                        'function _lmAddrHostIs() { return false; }\n' +
                        /* app-play-controls.js's one Legend World test of the buttons (#266 FX-UI-38): not Legend here */
                        'function _lmOnLegend() { return false; }\n' +
                        'function __is(el, sel) { return sel.split(",").some(function (s) { s = s.trim(); return s.charAt(0) === "." && el.className.split(" ").indexOf(s.slice(1)) !== -1; }); }\n' +
                        'function $(x) { return { length: 1,\n' +
                        '  on: function (ev, a, b) { if (typeof a === "function") __direct.push({ sel: x, fn: a }); else __deleg.push({ sel: a, fn: b }); return this; },\n' +
                        '  click: function () { var e = { preventDefault: function () { } }; window.__log.push("click " + x.name);\n' +
                        '    __direct.forEach(function (h) { if (typeof h.sel === "string" && __is(x, h.sel)) h.fn.call(x, e); });\n' +
                        '    if (!x.disabled) __deleg.forEach(function (h) { if (__is(x, h.sel)) h.fn.call(x, e); }); return this; },\n' +
                        '  closest: function () { return { length: x && x.inToast ? 1 : 0 }; }, val: function () { return x === "#nick" ? window.__nick : ""; } }; }\n' +
                        'function __btn(name, inToast) { return { name: name, className: "btn btn-play-guest", disabled: false, inToast: inToast, style: {}, classList: { contains: function () { return false; } }, closest: function () { return inToast ? {} : null; } }; }\n' +
                        'var __toast = __btn("toast", true), __menu = __btn("menu", false);\n' +
                        'var document = window.document = { getElementById: function () { return null; }, querySelectorAll: function (s) { return s === ".btn-play-guest" ? [__toast, __menu] : []; } };\n' +
                        'var core = window.core = { sendNick: function (n) { window.__log.push("sendNick " + n); legendmod._lmLastSpawnDispatch = { kind: "sent" }; return true; } };\n' +
                        'var chat = window.master = { _lmPlayReconnect: function () { }, ' + setNickSrc + ',\n' + loginSrc + ' };\n' +
                        'var ogario, legendmod;\n' +
                        'var application = window.application = { ws: "wss://arena-a", hideMenu: function () { }, showMenu: function (m) { window.__log.push("showMenu " + m); }, unlockButtons: function () { }, onPlay: function () { window.__log.push("onPlay"); },\n' +
                        meths.join(',\n') + '};\nvar app = application;\n' +
                        masterBind + ');\n' + appBind + ');', pc);
                    pc.legendmod = { play: false, _connectSeq: 1, _lmLife: 1, socket: { readyState: 1, OPEN: 1 }, _lmSpawnReady() { return true; } };
                    vm.runInContext('ogario = legendmod = window.legendmod;', pc);
                    const advance = (ms: number): void => { clock += ms; for (const [id, t] of [...timers.entries()]) if (t.at <= clock && timers.has(id)) { timers.delete(id); t.f(); } };
                    pc.application.quickResp();
                    const once = pc.__log.join() === 'click menu,sendNick ABCDEFGHIJKLMNO,onPlay';
                    const done = pc.application._lmQuickAuthPending(pc.legendmod);
                    advance(20000);
                    pc.application.quickResp();
                    advance(2000);
                    const noRetry = !!done && pc.__log.join() === 'click menu,sendNick ABCDEFGHIJKLMNO,onPlay' && !!pc.application._lmQuickReq;
                    check('#106 s5 7. the real master Play handler (setNick: nick cut to 15, sendNick) and the app handler (onPlay) run once each from the one menu button, never the toast; auth-pending presses nothing again',
                        once && noRetry, pc.__log.join());
                }
            }
            /* 8 & 10. transport:'none' guard & background autoResp mbAutoRespawn !== true fail-closed */
            {
                const s = makeSched({ mainAlive: false, seq: 1 });
                s.ctx.spects.push({ number: 2, player: true, active: false });
                s.ctx.multiboxPlayerEnabled = 99; /* missing unit -> lmActiveUnit gives transport:'none' */
                s.ctx.application.quickResp();
                const noneSafe = s.ctx.clicks === 0 && s.log.length === 0;
                s.ctx.defaultmapsettings.mbAutoRespawn = undefined;
                s.ctx.application.autoResp();
                const undefSafe = s.ctx.clicks === 0;
                s.ctx.defaultmapsettings.autoResp = undefined;
                s.ctx.spects.length = 0;
                s.ctx.application.autoResp();
                const autoUndefSafe = s.ctx.clicks === 0;
                check('#106 8/10. transport:none blocks P1 quickResp fallthrough; missing/undefined mbAutoRespawn or autoResp never clicks Play',
                    noneSafe && undefSafe && autoUndefSafe, JSON.stringify({ noneSafe, undefSafe, autoUndefSafe }));
            }
        }
        /* #106 9. six players (P1 dead without a socket, P2 dead, P3 alive, P4 dead, P5 alive, P6 dead; the dead units
         * on sockets that take no spawn): owner 2026-12-11, Tab visits every unit in slot order (P4 -> P5 -> P6 -> P2 -> P3)
         * with zero respawns; P1 (nothing to control without a socket) is passed */
        {
            const e = env({ focus: 2, mainAlive: false, units: 5, slots: true });
            e.unit(1).active = false; e.unit(3).active = false; e.unit(5).active = false;
            const seen: number[] = [];
            for (let i = 0; i < 5; i++) { e.ctx.application.multiboxchange(); seen.push(e.ctx.multiboxPlayerEnabled || 0); }
            check('#106 9. six players mixed alive/dead: Tab visits every unit in slot order with zero respawns, P1 without a socket passed',
                seen.join(',') === '3,4,5,1,2' && [1, 3, 5].every(n => e.unit(n).respawns === 0), seen.join(','));
        }
    }
}
groups.at('respawn');
/* decision 8: lmMbSteersLiving, the one test the death menus and the spectate click / tap ask (the
 * player you control is a living multibox unit, whatever the main player does) */
if (groups.on()) {
    const e = env({ focus: 2, mainAlive: false, units: 2 });
    const f = e.ctx.lmMbSteersLiving;
    if (typeof f !== 'function') check('lmMbSteersLiving found', false);
    else {
        const r: boolean[] = [];
        r.push(f());
        e.ctx.legendmod.isSpectateEnabled = true; r.push(f());
        e.ctx.legendmod.play = true; e.ctx.legendmod.isSpectateEnabled = false; r.push(f());
        check('steering a living unit: P1 dead, P1 spectating, P1 alive: yes', r.join() === 'true,true,true', r.join());
        const no: boolean[] = [];
        e.ctx.multiboxPlayerEnabled = null; no.push(f());
        e.ctx.multiboxPlayerEnabled = 2; e.unit(2).active = false; no.push(f());
        e.unit(2).active = null; no.push(f());
        e.unit(2).active = true; e.unit(2).player = false; no.push(f());
        e.ctx.multiboxPlayerEnabled = 9; no.push(f());
        check('    ... P1 selected, the selected unit dead / connecting / a spectator, a number without a unit: no', no.join() === 'false,false,false,false,false', no.join());
    }
    /* P1 dead with the death menu up, or spectating: the switch key to the living P2 hides the menu
     * (its mouse buttons, pad and phone buttons work again) and spawns nothing */
    for (const spec of [false, true]) {
        const s = env({ focus: null, mainAlive: false, units: 2 });
        let hidden = 0;
        s.ctx.application.hideMenu = () => { hidden++; };
        s.ctx.legendmod.isSpectateEnabled = spec;
        s.unit(1).active = false;
        /* the dead unit 1 (no socket that takes a spawn) is the next player: chosen without a spawn, then the living unit 2 */
        s.ctx.application.multiboxchange();
        const first = s.ctx.multiboxPlayerEnabled;
        s.ctx.application.multiboxchange();
        check('P1 ' + (spec ? 'spectating' : 'dead') + ', the switch key: the dead unit, then the living one controlled, the menu hidden, nothing spawned',
            first === 1 && s.ctx.multiboxPlayerEnabled === 2 && hidden === 2 && s.unit(2).respawns === 0 && s.unit(1).respawns === 0 && s.ctx.legendmod.play === false,
            first + ' ' + s.ctx.multiboxPlayerEnabled + ' / ' + hidden);
    }
}

/* Handoff 2026-11-28 section 2, the exact reproduction: application._lmMbFocus from production with
 * lmMbUnits() giving one unit, lmSetMbUnit() recording the source chosen, legendmod.play true, no
 * profiles; the target { number: 16, active: true, transformReady: () => false } (a unit of ours: in
 * spects), the focus on P1. The focus went to 16 with its orientation not verified. */
if (groups.on()) {
    const focus = block(v4, '        _lmMbFocus(sp) {');
    interface ReproCtx extends vm.Context {
        window: ReproCtx;
        spects: SwapUnit[];
        lmMbUnits: (out?: SwapUnit[]) => SwapUnit[];
        lmSetMbUnit: (n: number) => void;
        multiboxPlayerEnabled: number | null;
        application: { _lmMbFocus(sp: SwapUnit): void };
    }
    const ctx = { console, toastr: {}, Date } as unknown as ReproCtx;
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(sourcePaths.NET_TICK_PER_ENTRY + v4.slice(a, b), ctx);
    vm.runInContext('var legendmod = window.legendmod = { play: true }, LM = legendmod, profiles = [];\nfunction play() { }\n' +
        'var application = window.application = { ' + focus + ' };', ctx);
    const target = { number: 16, active: true, player: true, transformReady: () => false, respawn(this: SwapUnit) { this.respawns = (this.respawns || 0) + 1; } } as unknown as SwapUnit;
    ctx.spects.length = 0; ctx.spects.push(target);
    const set: number[] = [];
    ctx.lmMbUnits = (out) => { out = out || []; out.length = 0; out.push(target); return out; };
    ctx.lmSetMbUnit = (n) => { set.push(+n || 0); ctx.multiboxPlayerEnabled = +n || null; };
    ctx.multiboxPlayerEnabled = null;
    ctx.application._lmMbFocus(target);
    check('reproduction (handoff section 2): _lmMbFocus on a unit not verified while P1 plays: no focus change, the choice waits for its verification',
        set.indexOf(16) < 0 && !ctx.multiboxPlayerEnabled && target._lmFocusWait === 1 && !!target._lmWantFocusAt && !target.respawns, set.join() + ' / ' + ctx.multiboxPlayerEnabled);
}

/* Handoff 2026-11-28 (multibox spawn lifecycle) MB-03, the focus around a respawn inside the 2 s
 * limit, with the real respawn / _lmSpawn / _lmArmAutoResp of spect.js (a fake clock and timers;
 * P2 dead, its last spawn request 200 ms ago; P3 alive): the dead P2 chosen while P1 plays waits with
 * its respawn; P3 chosen afterwards wins, and P2's respawn, still sent at the first ms the limit
 * allows, takes no focus at its spawn. A respawn that fails when it runs ends its choice, so no
 * pending choice holds a later focus back; the dead unit in focus keeps its 25 s grace. */
if (groups.on()) {
    const names = ['respawn() {', '_lmElInitialPending(now) {', '_lmSpawnReady() {', '_lmSpawnOk(kind) {', '_lmLoginWaits() {', '_lmSpawn(kind) {', '_lmSpawnWait(now) {', '_lmRecovered() {', '_lmArmAutoResp(delay, kind) {', '_lmSelectionObsolete() {', '_lmCancelSelectionResp() {',
        '_lmCancelAutoResp() {', '_lmManualPend() {', '_lmFocusDrop() {', '_lmPendBound() {', '_lmUnitSync(why) {', '_lmFocusTo(target, why) {',
        '_lmLifeMark() {', '_lmOwnsLife(mark, living) {', '_lmDeadWait(why, dead) {'];
    const real = names.map((m) => block(sp, '    ' + m));
    const consts = ['LM_MB_SPAWN_GAP_MS', 'LM_MB_AUTORESP_FALLBACK_MS'].map((n) => (sp.match(new RegExp('^var ' + n + ' = .*;$', 'm')) || [])[0]);
    if (real.some((m) => !m) || consts.some((m) => !m)) check('spect.js respawn / _lmSpawn / _lmArmAutoResp found', false);
    else {
        const scene = (o: { focus?: number | null; mainAlive?: boolean }) => {
            const e = env({ focus: o.focus || null, mainAlive: o.mainAlive !== false, units: 2, slots: true });
            const c = e.ctx, timers = new Map<number, { fn: () => void; ms: number | undefined }>();
            let tid = 0;
            const p2 = e.unit(1), p3 = e.unit(2);
            const run = (): boolean => { const id = p2._lmAutoRespTimer!, t = timers.get(id); if (!t) return false; timers.delete(id); t.fn(); return true; };
            /* its first own cell (spect.js _lmAdoptOwn: a life, its lifecycle step) */
            const spawn = (u: SwapUnit): void => { u.active = true; u.cells = 3; u.openSecond = false; u._lmUnitSync('own cell'); u.beforecalculation(); };
            const res = Object.assign(e, { c, p2, p3, timers, run, spawn, clock: 1e6 });
            c.Date = class extends Date { static override now() { return res.clock; } };
            c['setTimeout'] = (fn: () => void, ms?: number) => { timers.set(++tid, { fn, ms }); return tid; };
            c['clearTimeout'] = (id: number) => { timers.delete(id); };
            vm.runInContext(consts.join('\n') + '\nvar defaultmapsettings = window.defaultmapsettings = { mbAutoRespawn: false };\n' +
                'var _lmR = (class { ' + real.join('\n') + ' }).prototype;\n' +
                'Object.getOwnPropertyNames(_lmR).forEach(function (k) { if (k !== "constructor") Unit.prototype[k] = _lmR[k]; });\n' +
                'Object.assign(Unit.prototype, { isSocketOpen() { return true; }, connectionOpened: true, integrity: false, connectionGeneration: 1, sends: 0, sendOk: true,\n' +
                ' handleSendNick() { if (!this.sendOk) return false; this.sends++; return true; } });', c);
            Object.assign(p2, { active: false, cells: 0, openSecond: false, _lmSpawnedOnce: true, _lmHasSpawned: true, _lmLife: 1, _lmLastSpawnReq: res.clock - 200 });
            Object.assign(p3, { cells: 3, openSecond: true, _lmSpawnedOnce: true });
            /* the fixture's flags: each unit written as they give */
            LCW.put(c.lmMbPlayers, p2); LCW.put(c.lmMbPlayers, p3);
            return res;
        };
        let e = scene({});
        e.c.application.mbSelectPlayer(2);
        const waits = pendOf(e.c) === e.p2 && e.p2._lmManualPend() && e.timers.size === 1 && e.p2.sends === 0 && e.got.length === 0;
        e.c.application.mbSelectPlayer(3);
        const later = pendOf(e.c) === null && e.p2._lmFocusOnSpawn === false && e.c.multiboxPlayerEnabled === 2 && e.got.join() === '2<0' &&
            e.timers.size === 0 && !e.p2._lmManualPend();
        e.clock += 1801; e.run();
        check('MB-03 (#106): dead P2 selection superseded by P3 before cooldown cancels selection respawn (zero stale sends); P3 wins',
            waits && later && e.p2.sends === 0 && e.c.multiboxPlayerEnabled === 2 && e.got.join() === '2<0' && pendOf(e.c) === null,
            [waits, later, e.p2.sends, e.timers.size, e.got.join()].join(' / '));
        e = scene({});
        e.p2._lmRespAuth = { origin: 'explicit', slotEpoch: e.p2.slotEpoch, connectionGeneration: e.p2.connectionGeneration || 0, life: +e.p2._lmLife! || 0 };
        e.p2.respawn();
        const expWaits = e.p2._lmManualPend() && e.timers.size === 1 && e.p2.sends === 0;
        e.c.application.mbSelectPlayer(3);
        e.clock += 1801; e.run(); e.spawn(e.p2);
        check('    ... explicit manual request on P2 survives P3 selection, sends at first ms allowed, and spawn takes no focus',
            expWaits && e.p2.sends === 1 && e.c.multiboxPlayerEnabled === 2 && e.got.join() === '2<0' && pendOf(e.c) === null,
            [expWaits, e.p2.sends, e.c.multiboxPlayerEnabled, e.got.join()].join(' / '));
        e = scene({});
        e.c.application.mbSelectPlayer(2);
        const blocked = pendOf(e.c) === e.p2 && e.c.lmMbAutoFocusOk(e.p3) === false;
        e.p2.sendOk = false;
        e.clock += 1801; e.run();
        const freed = pendOf(e.c) === null && e.p2._lmFocusOnSpawn === false && !e.p2._lmWantFocusAt && e.c.lmMbAutoFocusOk(e.p3) === true && e.p2.sends === 0;
        e.c.legendmod.play = false;
        e.p3.active = false; e.p3.cells = 0; e.p3.beforecalculation(); e.spawn(e.p3);
        check('    ... P2\'s respawn fails when it runs (nothing sent): its choice ends, and P1 dead, P3\'s spawn takes the focus (the stale choice held it back)',
            blocked && freed && e.c.multiboxPlayerEnabled === 2 && e.got.join() === '2<0', [blocked, freed, e.got.join()].join(' / '));
        /* bh17: the wall clock set back a minute 20 s into the dead P2's 25 s grace: its negative age kept the
         * choice waiting (and the auto focus held back) for the whole jump; the grace now ends there */
        e = scene({});
        e.c.application.mbSelectPlayer(2);
        e.clock += 20000;
        const inGrace = pendOf(e.c) === e.p2 && e.c.lmMbAutoFocusOk(e.p3) === false;
        e.clock -= 60000;
        check('    ... bh17: a wall clock set back a minute inside the chosen dead P2\'s 25 s grace ends it (it lasted the whole jump)',
            inGrace && pendOf(e.c) === null && e.c.lmMbAutoFocusOk(e.p3) === true, [inGrace, pendOf(e.c) === null].join(' / '));
        e = scene({ focus: 1, mainAlive: false });
        e.c.application.mbSelectPlayer(2);
        const pendIn = e.p2._lmManualPend() && e.c.multiboxPlayerEnabled === 1;
        e.p2.sendOk = false;
        e.clock += 1801; e.run();
        e.p2.beforecalculation();
        const kept = e.c.multiboxPlayerEnabled === 1 && e.got.length === 0 && e.p2._lmFocusOnSpawn === false && !!e.p2._lmWantFocusAt;
        e.clock += 25000; e.p2.beforecalculation();
        check('    ... the dead P2 in focus (P1 dead), its respawn failing the same way: it keeps the focus for its 25 s grace, then hands it to the living P3',
            pendIn && kept && e.c.multiboxPlayerEnabled === 2 && e.got.join() === '2<1', [pendIn, kept, e.got.join()].join(' / '));
        /* mblogin (owner report: P2 on the leaderboard as a guest with its profile name, its saved account
         * not logged in): P2 not yet spawned on its socket while its saved account's silent refresh runs
         * (spect/mb-login.js lmMbAccLogin, _lmAccGen). Chosen in the roster, its respawn went out at once
         * as a guest spawn and the refresh's login then sent nothing (_lmSpawnGen). Now the refresh is a
         * login wait as the popup's: nothing sent, the choice kept, and the login answer spawns it.
         * Without a refresh running the same choice still spawns at once. */
        const firstSpawn = (refreshing: boolean) => {
            const s = scene({});
            Object.assign(s.p2, { _lmHasSpawned: false, _lmSpawnedOnce: false, _lmLife: 0, _lmLastSpawnReq: 0, _lmAccGen: refreshing ? 1 : -1 });
            LCW.put(s.c.lmMbPlayers, s.p2);
            s.c.application.mbSelectPlayer(2);
            return s;
        };
        e = firstSpawn(true);
        const ok = (u: SwapUnit, k: string): boolean => !!u._lmSpawnOk && u._lmSpawnOk(k);
        const held = e.p2.sends === 0 && e.timers.size === 0 && e.p2._lmFocusOnSpawn === true && pendOf(e.c) === e.p2;
        const heldAuto = !ok(e.p2, 'auto') && !ok(e.p2, 'manual') && ok(e.p2, 'login');
        e.p2._lmAccGen = -1;
        const answered = !!e.p2._lmSpawn && e.p2._lmSpawn('login') && e.p2.sends === 1;
        const free = firstSpawn(false);
        check('    ... mblogin: a unit chosen while its saved account\'s refresh runs sends no guest spawn (focus kept); the login answer spawns it; no refresh: spawns at once',
            held && heldAuto && answered && free.p2.sends === 1, [held, heldAuto, answered, e.p2.sends, free.p2.sends].join(' / '));
    }
}

/* MB-RESPAWN, Quick Respawn's refresh of a unit (application.quickResp while P1 lives; Spect.rejoin):
 * with the real quickResp, rejoin, terminate, beforecalculation, _lmSpawn and lmSetMbUnit, a fake
 * connect() (a new socket generation, as spect.js connect: the old socket let go without its
 * onclose) and the new socket's hello (_lmSpawn 'hello'). Background auto-respawn off. */
if (groups.on()) {
    const rejoin = block(sp, 'Spect.prototype.rejoin = function () {');
    const names = ['_lmElInitialPending(now) {', '_lmSpawnReady() {', '_lmSpawnOk(kind) {', '_lmLoginWaits() {', '_lmSpawn(kind) {', '_lmSpawnWait(now) {', '_lmRecovered() {', '_lmSelectionObsolete() {',
        '_lmCancelSelectionResp() {', '_lmCancelAutoResp() {', '_lmManualPend() {', '_lmFocusDrop() {', '_lmPendBound() {', '_lmLifeMark() {', '_lmOwnsLife(mark, living) {', '_lmDeadWait(why, dead) {'];
    const real = names.map((m) => block(sp, '    ' + m));
    const qr = ['function lmActiveUnit(', '        quickResp() {', '        _lmQuickCancel(why) {'].map((m, i) => block(v4, m) || (i === 2 ? '' : null));
    const gap = (sp.match(/^var LM_MB_SPAWN_GAP_MS = .*;$/m) || [])[0];
    if (!rejoin || real.some((m) => !m) || qr.some((m) => m === null) || !gap) check('MB-RESPAWN: Spect#rejoin, spect.js _lmSpawn and application.quickResp found', false, (rejoin ? '' : 'rejoin ') + names.filter((_n, i) => !real[i]).join());
    else {
        const scene = (o: { focus?: number | null; p2Alive: boolean }) => {
            const e = env({ focus: o.focus || null, mainAlive: true, units: 1, slots: true });
            const c = e.ctx, p2 = e.unit(1);
            vm.runInContext(gap + '\nvar defaultmapsettings = window.defaultmapsettings = { quickResp: true, mbAutoRespawn: false, autoResp: false };\n' +
                'var Spect = { _lmNoUnitServer() { return false; } }, ogario = legendmod, __gen = 1;\n' +
                'var _lmR = (class { ' + real.join('\n') + ' }).prototype;\n' +
                'Object.getOwnPropertyNames(_lmR).forEach(function (k) { if (k !== "constructor") Unit.prototype[k] = _lmR[k]; });\n' +
                rejoin.replace('Spect.prototype.rejoin', 'Unit.prototype.rejoin') + ';\n' +
                'Object.assign(Unit.prototype, { isSocketOpen() { return !!this.socket && this.socket.readyState === 1; }, integrity: false, sends: 0, connects: 0,\n' +
                ' handleSendNick() { this.sends++; return true; },\n' +
                ' connect() { this.connects++; (this.oldSockets = this.oldSockets || []).push(this.socket); this.socket = { readyState: 0, OPEN: 1 }; this.active = null; this.connectionOpened = false;\n' +
                '  this.closedByUser = false; this.connectionGeneration = ++__gen; this._lmUnitSync("connect"); } });\n' +
                qr[0] + '\nObject.assign(application, { ' + qr.slice(1).filter(Boolean).join(',\n') + ' });\n' +
                'if (typeof application._lmQuickCancel !== "function") application._lmQuickCancel = function () { };', c);
            /* P2 has lived (its life 1) on socket generation 1, a cell on it */
            Object.assign(p2, { socket: { readyState: 1, OPEN: 1 }, connectionOpened: true, connectionGeneration: 1, openSecond: true, _lmSpawnedOnce: true, _lmHasSpawned: true, _lmLife: 1, cells: 3,
                _lmSpawnGen: 1, _lmLastSpawnReq: Date.now() - 60000 });
            if (!o.p2Alive) Object.assign(p2, { active: false, cells: 0, openSecond: false, _lmDeadIdle: true });
            LCW.put(c.lmMbPlayers, p2);
            /* the new socket's hello, then its first own cell */
            const hello = (): boolean => { if (p2.socket) p2.socket.readyState = 1; p2.connectionOpened = true; p2._lmUnitSync('socket open'); return typeof p2._lmSpawn === 'function' && p2._lmSpawn('hello'); };
            const quick = (): void => { if (c.application.quickResp) c.application.quickResp(); };
            const spawn = (): void => { p2.active = true; p2.cells = 3; p2.openSecond = false; p2._lmUnitSync('own cell'); p2.beforecalculation(); };
            return Object.assign(e, { c, p2, hello, spawn, quick });
        };
        /* P1 alive and controlled, P2 dead (Background auto-respawn off): without the refresh the dead wait held it */
        let e = scene({ p2Alive: false });
        const sock0 = e.p2.socket;
        e.quick();
        const fresh = e.p2.connects === 1 && !!e.p2.oldSockets && e.p2.oldSockets[0] === sock0 && e.p2.connectionGeneration === 2 && e.p2._lmIdleReq === 2 && e.p2._lmDeadIdle === false;
        const sent = e.hello();
        e.spawn();
        check('MB-RESPAWN: quick respawn, P1 alive, P2 dead: P2 rejoins on a new socket generation, its hello spawns it; P1 keeps the control',
            fresh && sent && e.p2.sends === 1 && e.p2.active === true && e.c.legendmod.play === true && !e.c.multiboxPlayerEnabled && e.got.length === 0 && pendOf(e.c) === null,
            [fresh, sent, e.p2.sends, e.p2.connectionGeneration, e.p2._lmIdleReq, e.c.multiboxPlayerEnabled, e.got.join()].join(' / '));
        /* P1 alive and controlled, P2 alive: a fresh connection for P2, no death, P1 untouched */
        e = scene({ p2Alive: true });
        e.quick();
        const fresh2 = e.p2.connects === 1 && e.p2.connectionGeneration === 2 && e.p2.active === null && e.c.legendmod.play === true && !e.c.multiboxPlayerEnabled && e.c.menuShown === 0;
        const sent2 = e.hello();
        e.spawn();
        check('MB-RESPAWN: quick respawn, P1 alive, P2 alive: P2 rejoins (fresh connection) and spawns on it, P1 untouched and controlled',
            fresh2 && sent2 && e.p2.sends === 1 && e.p2.active === true && !e.c.multiboxPlayerEnabled && e.got.length === 0, [fresh2, sent2, e.p2.sends, e.got.join()].join(' / '));
        /* P2 alive and controlled (P1 alive): its life ends as at a lost socket (the control goes to
         * P1), and it takes the control back at its spawn on the new connection */
        e = scene({ p2Alive: true, focus: 1 });
        e.quick();
        const handed = e.got.join() === '0<1' && !e.c.multiboxPlayerEnabled && pendOf(e.c) === e.p2 && e.p2.connectionGeneration === 2 && e.c.menuShown === 0;
        e.hello(); e.spawn();
        check('MB-RESPAWN: quick respawn, the controlled P2 alive: control to P1 while it rejoins, back to P2 at its spawn (one event each)',
            handed && e.got.join() === '0<1,1<0' && e.c.multiboxPlayerEnabled === 1 && pendOf(e.c) === null, [handed, e.got.join(), e.c.multiboxPlayerEnabled].join(' / '));
        /* the most recently controlled unit (lmSetMbUnit's _lmCtlSeq) */
        e = scene({ p2Alive: true, focus: 1 });
        e.c.lmSetMbUnit(0);
        check('MB-RESPAWN: lmSetMbUnit marks the unit the control leaves (_lmCtlSeq, the focusSeq)', !!e.p2._lmCtlSeq && e.p2._lmCtlSeq === e.c.lmMbPlayers.focusSeq, String(e.p2._lmCtlSeq));
    }
}

/* MB-WAIT (owner report 2026-12-08: a unit spawned by itself, a spawn is for the switch key or its
 * chip): with the real Spect#onclose, respawn and _lmSpawn, a fake connect() and the new socket's hello
 * (_lmSpawn 'hello', as a reconnect, a server change's _lmServerMove or the network back reach it). A
 * unit alive when its socket was lost waits connected on the new socket (DEAD_IDLE, chip "dead"): its
 * hello spawns nothing with Background auto-respawn off; the switch key (#118 'switch-respawn') spawns
 * it; Background auto-respawn on spawns it at the hello; a unit that never lived still spawns there. */
if (groups.on()) {
    const names = ['onclose(socket, generation) {', 'respawn() {', '_lmElInitialPending(now) {', '_lmSpawnReady() {', '_lmSpawnOk(kind) {', '_lmLoginWaits() {', '_lmSpawn(kind) {', '_lmSpawnWait(now) {',
        '_lmRecovered() {', '_lmSelectionObsolete() {', '_lmCancelSelectionResp() {', '_lmCancelAutoResp() {', '_lmManualPend() {', '_lmFocusDrop() {', '_lmPendBound() {', '_lmLifeMark() {', '_lmOwnsLife(mark, living) {', '_lmDeadWait(why, dead) {'];
    const real = names.map((m) => block(sp, '    ' + m));
    /* MB-HOLD (below): the end of a login wait (spect/unit-spawn.js); its check fails when they are missing */
    const holdReal = ['_lmLoginEnd(guest, timedOut) {', '_lmLoginRelease() {', '_lmGuestHolds() {'].map((m) => block(sp, '    ' + m)).filter((m): m is string => !!m);
    const gap = (sp.match(/^var LM_MB_SPAWN_GAP_MS = .*;$/m) || [])[0];
    if (real.some((m) => !m) || !gap) check('MB-WAIT: Spect#onclose, respawn and _lmSpawn found', false, names.filter((_n, i) => !real[i]).join());
    else {
        type WaitCtx = SwapCtx & { lmMbStatus(p: unknown, written?: boolean): string; lmMbPlayers: SwapCtx['lmMbPlayers'] & { stateName(p: unknown): string } };
        const scene = (o: { auto: boolean; lived: boolean }) => {
            const e = env({ focus: null, mainAlive: true, units: 1, slots: true });
            const c = e.ctx as WaitCtx, p2 = e.unit(1);
            /* quiet: onclose logs 'closed' */
            (c as unknown as { console: unknown }).console = { log() { }, warn() { }, error: console.error };
            vm.runInContext(gap + '\nvar defaultmapsettings = window.defaultmapsettings = { autoResp: ' + String(o.auto) + ', mbAutoRespawn: ' + String(o.auto) + ', mbSwitchAfterDeath: true };\n' +
                'var Spect = { _lmNoUnitServer() { return false; }, _lmOffline() { return false; } }, WebSocket = { CONNECTING: 0, OPEN: 1 }, __gen = 1, __t = 0;\n' +
                'var setTimeout = function () { return ++__t; }, clearTimeout = function () { };\n' +
                'var _lmR = (class { ' + real.concat(holdReal).join('\n') + ' }).prototype;\n' +
                'Object.getOwnPropertyNames(_lmR).forEach(function (k) { if (k !== "constructor") Unit.prototype[k] = _lmR[k]; });\n' +
                'Object.assign(Unit.prototype, { isSocketOpen() { return !!this.socket && this.socket.readyState === 1; }, integrity: false, closedByUser: false, sends: 0, connects: 0,\n' +
                ' handleSendNick() { this.sends++; return true; }, flushCellsData() { }, _lmDropLooks() { }, resetConnectionState() { }, _lmTileSync() { },\n' +
                ' connect() { this.connects++; this.socket = { readyState: 0, OPEN: 1 }; this.active = null; this.connectionOpened = false;\n' +
                '  this.closedByUser = false; this.connectionGeneration = ++__gen; this._lmUnitSync("connect"); } });', c);
            /* lived: P2 alive (its life 1) on socket generation 1; else added, its first socket still connecting */
            if (o.lived) Object.assign(p2, { socket: { readyState: 1, OPEN: 1 }, connectionOpened: true, connectionGeneration: 1, active: true, cells: 3, openSecond: true, _lmSpawnedOnce: true,
                _lmHasSpawned: true, _lmLife: 1, _lmSpawnGen: 1, _lmLastSpawnReq: Date.now() - 60000 });
            else Object.assign(p2, { socket: { readyState: 0, OPEN: 1 }, connectionOpened: false, connectionGeneration: 1, active: null, cells: 0, _lmLife: 0 });
            LCW.put(c.lmMbPlayers, p2);
            /* its socket lost (Spect#onclose), the reconnect timer's connect, then the new socket's hello */
            const drop = (): void => { if (p2.onclose) p2.onclose(p2.socket, p2.connectionGeneration); };
            const hello = (): boolean => { if (p2.socket) p2.socket.readyState = 1; p2.connectionOpened = true; p2._lmUnitSync('socket open'); return typeof p2._lmSpawn === 'function' && p2._lmSpawn('hello'); };
            const spawn = (): void => { p2.active = true; p2.cells = 3; p2.openSecond = false; p2._lmUnitSync('own cell'); p2.beforecalculation(); };
            return { c, p2, drop, hello, spawn, connect: (): void => { (p2 as unknown as { connect(): void }).connect(); } };
        };
        /* P2 alive, its socket lost and back (Background auto-respawn off): it waits, connected */
        let e = scene({ auto: false, lived: true });
        e.drop(); e.connect();
        const sent = e.hello();
        const waits = !sent && e.p2.sends === 0 && e.p2.active === null && e.p2._lmDeadIdle === true && e.c.lmMbPlayers.stateName(e.p2) === 'DEAD_IDLE' && e.c.lmMbStatus(e.p2, true) === 'dead';
        check('MB-WAIT: P2 alive when its socket was lost: the new socket\'s hello spawns nothing, it waits connected (DEAD_IDLE, chip "dead"; it spawned by itself)',
            waits, [sent, e.p2.sends, e.p2._lmDeadIdle, e.c.lmMbPlayers.stateName(e.p2), e.c.lmMbStatus(e.p2, true)].join(' / '));
        /* the switch key (#118: the other of two players is not alive) spawns it, on this socket */
        const tab = e.c.application.mbSelectAdjacent(1) as unknown, tabWhy = e.c.lmMbPlayers.selectWhy;
        e.spawn();
        check('    ... the switch key spawns it (switch-respawn, one request), it lives again',
            tab === true && e.p2.sends === 1 && e.p2.active === true && tabWhy === 'switch-respawn', [tab, e.p2.sends, tabWhy].join(' / '));
        /* Background auto-respawn on (the player's opt-in): the hello spawns it */
        e = scene({ auto: true, lived: true });
        e.drop(); e.connect();
        const autoSent = e.hello();
        check('    ... with Background auto-respawn on, the new socket\'s hello spawns it', autoSent && e.p2.sends === 1, [autoSent, e.p2.sends].join(' / '));
        /* a unit added whose first socket dropped before its hello: that Add is answered on the next one */
        e = scene({ auto: false, lived: false });
        e.drop(); e.connect();
        const addSent = e.hello();
        check('    ... a unit that never lived (its Add not answered yet) still spawns at the next socket\'s hello', addSent && e.p2.sends === 1 && e.p2._lmDeadIdle !== true,
            [addSent, e.p2.sends, e.p2._lmDeadIdle].join(' / '));

        /* MB-HOLD (owner report 2026-12-08, live on agar.io: P2 spawned by itself as a guest under the profile
         * nick after "Multibox is taking a long time to start"): P2, added and never alive, waits for its login
         * (window.MultiPending, its 60 s bound); the bound runs out with no answer and no click (the real
         * _lmLoginEnd(true, true) of _armMultiPendingTimeout). It spawned a guest at once; now it sends nothing
         * and waits connected (_lmHoldGuest, chip "dead"), a reconnect's hello spawns nothing either, and the
         * switch key (#118 'switch-respawn') spawns it. Fails on the old code (one guest spawn at the end). */
        const holdOk = holdReal.length === 3;
        e = scene({ auto: false, lived: false });
        type HoldUnit = SwapUnit & { _lmLoginEnd?(guest: boolean, timedOut?: boolean): boolean; _lmHoldGuest?: boolean; _lmPendGen?: number | undefined; _lmPendEpoch?: number | undefined };
        const hp = e.p2 as HoldUnit;
        if (hp.socket) hp.socket.readyState = 1;
        hp.connectionOpened = true; hp._lmUnitSync('socket open');
        e.c.MultiPending = hp; hp._lmPendGen = hp.connectionGeneration; hp._lmPendEpoch = hp.slotEpoch; hp._lmUnitSync('hello');
        const waitState = e.c.lmMbPlayers.stateName(hp);
        if (typeof hp._lmLoginEnd === 'function') hp._lmLoginEnd(true, true);
        const heldOk = hp.sends === 0 && hp._lmHoldGuest === true && e.c.MultiPending === null && e.c.lmMbPlayers.stateName(hp) === 'LOBBY' && e.c.lmMbStatus(hp, true) === 'dead';
        check('MB-HOLD: P2 never alive, its login wait runs out (60 s, no answer, no click): no guest spawn by itself, it waits connected for the player (chip "dead")',
            holdOk && waitState === 'LOGIN_WAIT' && heldOk, [holdOk, waitState, hp.sends, hp._lmHoldGuest, e.c.lmMbPlayers.stateName(hp), e.c.lmMbStatus(hp, true)].join(' / '));
        e.drop(); e.connect();
        const holdHello = e.hello();
        const tabH = e.c.application.mbSelectAdjacent(1) as unknown, tabHWhy = e.c.lmMbPlayers.selectWhy;
        const sentOnTab = hp.sends;
        e.spawn();
        check('    ... its reconnect\'s hello spawns nothing; the switch key spawns it (switch-respawn, one request) and it lives',
            !holdHello && tabH === true && tabHWhy === 'switch-respawn' && sentOnTab === 1 && hp._lmHoldGuest === false && hp.active === true,
            [holdHello, tabH, tabHWhy, sentOnTab, hp._lmHoldGuest, hp.active].join(' / '));

        /* #186 MB-AR01: all 4 (autoResp, mbAutoRespawn) pairs enforce global autoResp veto, abort pending auto timers,
         * and block hello/login on un-acked prior spawns (_lmHasSpawned && !active) */
        const comboResults: string[] = [];
        for (const [ar, mbar] of [[false, false], [false, true], [true, false], [true, true]] as const) {
            const sc = scene({ auto: false, lived: true });
            const scDms = sc.c.defaultmapsettings || (sc.c.defaultmapsettings = {});
            scDms['autoResp'] = ar;
            scDms['mbAutoRespawn'] = mbar;
            const u = sc.p2 as HoldUnit & { _lmSpawn(k: string): boolean; _lmDeadIdle?: boolean; _lmHasSpawned?: boolean; _lmLastSpawnReq?: number; _lmAutoRespFor?: unknown };
            u.active = false;
            u._lmDeadIdle = false; /* simulate prior un-acked spawn where _lmDeadIdle was cleared */
            u._lmHasSpawned = true;
            u._lmAutoRespFor = undefined;
            sc.drop(); sc.connect();
            const hSent = sc.hello();
            const wantAuto = ar && mbar;
            u._lmDeadIdle = true; u._lmLastSpawnReq = Date.now() - 60000;
            const aSent = u._lmSpawn('auto');
            comboResults.push([ar ? 1 : 0, mbar ? 1 : 0, hSent ? 1 : 0, aSent ? 1 : 0, wantAuto ? 1 : 0].join(':'));
        }
        check('#186 MB-AR01: all 4 autoResp/mbAutoRespawn combinations enforce global autoResp veto on hello & auto paths (even un-acked prior spawns)',
            comboResults.join() === '0:0:0:0:0,0:1:0:0:0,1:0:0:0:0,1:1:1:1:1', comboResults.join());
    }
}

/* Held Multibox input and a switch of the player you control (the switch key, lmSetMbUnit; part III
 * "held actions must not affect the wrong player"): with the real lmActiveUnit, window.core.act and
 * the application's feeds, macros, Pause, dance and application._lmFocusInputEnd. What is held on P1
 * (macro feed held with E, the phone's held Feed, Pause, a 16 split under way, dance and Limit
 * position) ends there at the switch and nothing of it reaches P2; the key still held is no new press,
 * a new press acts on P2. Away and back before the next feed or split ends it too. */
if (groups.on()) {
    const ca = v4.indexOf('\n        act(m, bound) {'), cb = v4.indexOf('\n        specialOn() {', ca);
    const ms = ['_lmLifeInputEnd(', 'feed(', '_lmFeedTick(', '_lmStartMacroFeedLoop(', '_lmStopFeed(', 'macroFeed(', 'macrobotFeed(', 'macroFeedPerm(', '_lmMacroId(', '_lmMacroSame(', '_lmSplitRun(',
        'split(', 'split16(', 'setPause(', 'dance(', 'limitPosition(', '_lmAimEnd('].map((m) => block(v4, '\n        ' + m));
    const au = block(v4, 'function lmActiveUnit(');
    /* (a file without _lmFocusInputEnd runs the same checks without it) */
    const fe = block(v4, '\n        _lmFocusInputEnd(');
    if (fe) ms.push(fe);
    /* setPause's #pause-hud update (a file without it runs the same checks without it) */
    const ph = block(v4, '\n        _lmSyncPauseHud(');
    if (ph) ms.push(ph);
    /* the application's Botseject (the bot macro feed's send; window.core.Botseject has the same name) */
    const be = block(v4, '\n        Botseject(bound) {\n            return !!(');
    if (be) ms.push(be);
    /* the macro feed's time from one feed to the next (#136 LAT-04; a file without it runs the same checks) */
    const fg = block(v4, '\n        _lmMacroFeedGap(');
    if (fg) ms.push(fg);
    if (ca < 0 || cb < 0 || !au || ms.some((m) => !m)) check('held input code found (lmActiveUnit, window.core.act, feeds, macros, Pause, dance)', false);
    else {
        const make = () => {
            const e = env({ focus: null, mainAlive: true, units: 1, slots: true }), c = e.ctx;
            /* the virtual clock (lib/test-helpers.ts advanceClock) */
            const clk: { now: number; timers: Array<{ f: () => void; at: number }>; frames: Array<(ts: number) => void> } = { now: 0, timers: [], frames: [] };
            const sent: string[] = [];
            c['performance'] = { now: () => clk.now };
            c['setTimeout'] = (f: () => void, d?: number) => { clk.timers.push({ f, at: clk.now + Math.max(0, d || 0) }); return clk.timers.length; };
            c['clearTimeout'] = () => { };
            c['requestAnimationFrame'] = (f: (ts: number) => void) => { clk.frames.push(f); return clk.frames.length; };
            c['cancelAnimationFrame'] = () => { clk.frames = []; };
            const clockFn = block(v4, 'function lmClockMs(') || '';
            vm.runInContext(testHelpers.actionPolicySource() + au + '\n' + clockFn + '\nwindow.core = {' + v4.slice(ca, cb) + '\n};\nObject.assign(application, {\n' + ms.map((m) => m!.trim()).join(',\n') + '\n});\n' +
                'var defaultmapsettings = { macroFeeding: 10 }, ogario = legendmod; function resetonkeydown() { } function $() { return { show() { }, hide() { } }; }\n' +
                'window._lmSplitDelay = function (n) { return 40 * n; };', c);
            const who = (name: string, o: object): void => {
                Object.assign(o, { socket: {}, sendEject() { sent.push(name + ':feed'); }, sendSplit() { sent.push(name + ':split'); }, sendBotEject() { sent.push(name + ':bot'); } });
            };
            who('P1', c.legendmod); c.legendmod.serverType = 'agario'; c.legendmod.resetTargetPosition = () => { };
            who('P2', e.unit(1));
            c.application._lmLifeStartAt = 1;
            const run = (ms2: number, frameMs?: number): void => advanceClock(clk, ms2, frameMs);
            /* the switch key (Tab): P1 <-> P2 */
            const tab = () => c.application.multiboxchange();
            return { e, c, clk, app: c.application, sent, run, tab, n: (name: string, from?: number) => sent.slice(from || 0).filter((s) => s.indexOf(name + ':') === 0).length };
        };
        {
            const t = make();
            t.c._lmMacroFeedHeld = () => true; /* E stays held */
            t.app.macroFeed!(true); t.run(100);
            const fed = t.n('P1');
            t.tab();
            const ok = t.c.multiboxPlayerEnabled === 1 && !t.app.macroFeedActive, at = t.sent.length;
            t.run(300);
            check('macro feed held on P1, the switch key to P2: P1 feed stopped at the switch, P2 receives no feed while E stays held', fed >= 5 && ok && t.sent.length === at,
                'P1 ' + fed + ', focus ' + t.c.multiboxPlayerEnabled + ', active ' + t.app.macroFeedActive + ', after: ' + t.sent.slice(at).join());
            t.c._lmMacroFeedHeld = () => false; t.app.macroFeed!(false); /* E let go */
            t.app.macroFeed!(true); t.run(300);
            check('    ... E pressed again: it feeds P2 (the player you control now)', t.n('P2', at) >= 5 && t.n('P1', at) === 0, t.sent.slice(at).join());
        }
        {
            const t = make();
            t.c._lmMacroFeedHeld = () => true;
            t.app.macroFeed!(true); t.run(100);
            t.tab(); t.tab(); /* away to P2 and back to P1 before the next feed */
            const at = t.sent.length;
            t.run(300);
            check('macro feed held on P1, switched to P2 and back before the next feed: it does not go on (a new press needed)', t.c.multiboxPlayerEnabled == null && t.sent.length === at && !t.app.macroFeedActive,
                'focus ' + t.c.multiboxPlayerEnabled + ', after: ' + t.sent.slice(at).join());
        }
        /* #146 LM-B91: the focus left on a unit that is gone (removed: lmMbFocusCheck moves it to P1 at the
         * press's lookup, which then gives no target): the held, bot and permanent macro feeds start nothing
         * (no feed to P1, no timer), as a single feed; the next press feeds P1 */
        for (const kind of ['held', 'bot', 'perm'] as const) {
            const t = make();
            t.c._lmMacroFeedHeld = () => true;
            t.c.multiboxPlayerEnabled = 1;
            (t.e.unit(1) as SwapUnit & { _lmRemoved?: boolean })._lmRemoved = true;
            const press = (): void => { if (kind === 'held') t.app.macroFeed!(true); else if (kind === 'bot') t.app.macrobotFeed!(true); else t.app.macroFeedPerm!(true); };
            press();
            const timersAt = t.clk.timers.length;
            t.run(300);
            const quiet = t.sent.length === 0 && timersAt === 0 && !t.app.macroFeedActive && !t.app.macrobotFeedActive && !t.app.feedIntervalPerm;
            const focusP1 = t.c.multiboxPlayerEnabled == null, sentStale = t.sent.length;
            press();
            t.run(100);
            check('#146 LM-B91 ' + kind + ' macro feed pressed with the focus on a removed unit: nothing sent, no timer (' + sentStale + ' / ' + timersAt + '); the next press feeds P1',
                quiet && focusP1 && t.n('P1') >= 2 && t.n('P2') === 0, 'sent ' + t.sent.join() + ', focus ' + t.c.multiboxPlayerEnabled);
        }
        /* #120: the life or the socket the held feed started on ends while E stays held (a death and its
         * respawn, a reconnect): the feed loop ends at its next tick without a feed, and the new life or
         * socket gets none until E is pressed again; the keyup's stop then changes nothing */
        for (const how of ['death and respawn', 'reconnect'] as const) {
            const t = make();
            t.c._lmMacroFeedHeld = () => true;
            t.app.macroFeed!(true); t.run(100);
            const lm = t.c.legendmod as SwapCtx['legendmod'] & { _lmLife?: number };
            if (how === 'death and respawn') {
                lm.play = false; t.run(50);
                lm.play = true; t.app._lmLifeStartAt = 2; lm._lmLife = (+(lm._lmLife || 0)) + 1;
            } else {
                lm.socket = {};
            }
            const at = t.sent.length;
            t.run(300);
            const quiet = t.sent.length === at && !t.app.macroFeedActive;
            t.c._lmMacroFeedHeld = () => false; t.app.macroFeed!(false);
            t.app.macroFeed!(true); t.run(300);
            check('#120 macro feed held on P1 (E down), ' + how + ' while held: no feed to the new ' + (how === 'reconnect' ? 'socket' : 'life') + ', the loop ended; E pressed again feeds it',
                quiet && t.n('P1', at) >= 5 && t.n('P2', at) === 0, 'quiet ' + quiet + ', after: ' + t.sent.slice(at).join());
        }
        {
            /* the phone's held Feed (LMmobile.js feedStart / feedStop: _lmMobileFeedHeld; while held its feedLost
             * listens to the lifeInputEnd hook and stops it on lost) */
            const t = make();
            let held = true;
            t.c._lmMobileFeedHeld = () => held;
            t.c._lmHooks!.on('lifeInputEnd', (d) => { if (d.lost && held) { held = false; t.app.macroFeed!(false); } });
            t.app.macroFeed!(true); t.run(100);
            const fed = t.n('P1');
            t.tab();
            const at = t.sent.length;
            t.run(300);
            check('phone Feed held on P1, the switch to P2: the held Feed ends, P2 is not fed (it used to follow the focus)', fed >= 5 && !held && !t.app.macroFeedActive && t.sent.length === at,
                'held ' + held + ', after: ' + t.sent.slice(at).join());
        }
        {
            /* freeze: Pause (R) holds the player you control (and the inactive ones, LM.sendPosition / spect.js sendCursor) */
            const t = make();
            t.app.setPause!();
            const on = t.app.pause === true && t.c.legendmod.pause === true;
            t.tab();
            check('Pause (freeze) on P1, the switch to P2: it ends at the switch, P2 is not frozen by it', on && t.c.multiboxPlayerEnabled === 1 && !t.app.pause && !t.c.legendmod.pause,
                'on ' + on + ', pause ' + t.app.pause + '/' + t.c.legendmod.pause);
            t.app.setPause!();
            check('    ... pressed again: P2 (now controlled) is paused', t.app.pause === true);
        }
        {
            /* a held split macro: the 16 split's 4 splits 40 ms apart */
            const t = make();
            t.app.split16!(); t.run(10);
            t.tab();
            t.run(500);
            check('16 split on P1, the switch to P2 after its first split: P2 receives none of the rest, P1 none either', t.sent.join() === 'P1:split', t.sent.join());
            const u = make();
            u.app.split16!(); u.run(10);
            u.tab(); u.tab();
            u.run(500);
            check('16 split on P1, switched to P2 and back before its second split: the rest is not sent (to anyone)', u.sent.join() === 'P1:split', u.sent.join());
        }
        {
            /* dance (ALT+R) and Limit position held: both aim the player you control (spect.js _lmAimSend, LM.sendPosition) */
            const rd = (o: Record<string, unknown>, k: string): unknown => o[k];
            const t = make();
            t.app.dance!(true); t.app.limitPosition!(true);
            t.tab();
            check('dance and Limit position held on P1, the switch to P2: both end at the switch (P2 does not dance / keep the line)', t.c.legendmod.dance === false && rd(t.c, 'followStraight') === false,
                'dance ' + t.c.legendmod.dance + ', straight ' + t.c.followStraight);
        }
        /* #136 LAT-04: the held macro feed (E, a mouse or pad button, the phone's Feed) and the bot macro
         * feed run on time, not on frames: one feed at the press, then one every Macro feeding ms
         * (macroFeeding, at least 10 ms as the permanent feed: at most 100 a second, what a 144 Hz screen
         * gave the held feed at 10 ms) at 30, 60 and 144 frames a second alike. A 500 ms stall resumes
         * from its end (no burst of the missed feeds); the keyup stops it at once; a hidden tab feeds nothing. */
        {
            type FeedCtx = { defaultmapsettings: { macroFeeding: number }; document?: { hidden: boolean } };
            const held = (gap: number, fps: number, bot: boolean) => {
                const t = make(), s = t.c as unknown as FeedCtx, kind = bot ? 'P1:bot' : 'P1:feed';
                s.defaultmapsettings.macroFeeding = gap;
                t.c._lmMacroFeedHeld = () => true;
                const cnt = (from?: number): number => t.sent.slice(from || 0).filter((x) => x === kind).length;
                if (bot) t.app.macrobotFeed!(true); else t.app.macroFeed!(true);
                const first = cnt();
                t.run(1000, 1000 / fps);
                return { t, s, fm: 1000 / fps, first, second: cnt(), cnt };
            };
            const rates: string[] = [];
            let rateOk = true;
            for (const bot of [false, true]) for (const gap of [5, 10, 80]) for (const fps of [30, 60, 144]) {
                const r = held(gap, fps, bot), want = 1 + Math.floor(1000 / Math.max(10, gap));
                rates.push((bot ? 'bot ' : 'held ') + gap + ' ms @' + fps + ' fps: ' + r.second);
                if (r.first !== 1 || r.second !== want) rateOk = false;
            }
            console.log('     LAT-04 feeds in the first 1000 ms (the press included): ' + rates.join(', '));
            check('LAT-04 held and bot macro feed: the first feed at the press, then one every max(10, Macro feeding) ms over 1 s at 30, 60 and 144 fps alike (101 at 10 ms, 13 at 80 ms; 5 ms gives 101, no more than 144 fps gave at 10 ms)', rateOk, rates.join(', '));
            {
                const r = held(10, 60, false), at = r.t.sent.length;
                r.t.clk.now += 500; /* the main thread blocked for 500 ms: no timer and no frame ran */
                r.t.run(1, r.fm);
                const burst = r.cnt(at);
                r.t.run(99, r.fm);
                check('LAT-04 a 500 ms stall while E is held: one feed at its end (not the 50 it missed), then one every 10 ms from there', burst === 1 && r.cnt(at) === 11, 'at the end ' + burst + ', in 100 ms ' + r.cnt(at));
            }
            for (const bot of [false, true]) {
                const t = make(), at0 = t.sent.length;
                t.c._lmMacroFeedHeld = () => true;
                if (bot) t.app.macrobotFeed!(true); else t.app.macroFeed!(true);
                t.run(5, 1000 / 60);
                t.c._lmMacroFeedHeld = () => false;
                if (bot) t.app.macrobotFeed!(false); else t.app.macroFeed!(false);
                t.run(500, 1000 / 60);
                check('LAT-04 ' + (bot ? 'bot' : 'held') + ' macro feed let go 5 ms after the press: only the press\'s feed, nothing after the keyup',
                    t.sent.length - at0 === 1 && !(bot ? t.app.macrobotFeedActive : t.app.macroFeedActive), t.sent.slice(at0).join());
            }
            {
                const r = held(10, 60, false);
                r.s.document = { hidden: true }; /* hidden while still read as held (the phone's Feed) */
                const at = r.t.sent.length;
                r.t.run(500, r.fm);
                const hid = r.cnt(at);
                r.s.document.hidden = false;
                const at2 = r.t.sent.length;
                r.t.run(100, r.fm);
                check('LAT-04 a hidden tab: no feed while hidden; shown again, one every 10 ms (no burst)', hid === 0 && r.cnt(at2) === 10, 'hidden ' + hid + ', shown 100 ms ' + r.cnt(at2));
            }
        }
    }
}

/* LC: the observe-only player lifecycle (mb-players.js lmMbPlayers.unitState / checkInvariants) on
 * the multibox scene of the real code (developers/tests/lib/mbplayers.js, the player calls of
 * application): five players, Full Map off and on; the switch keys, the roster's choice, deaths,
 * a respawn chosen, a dropped socket and its reconnect, a removal and Add Player again. After every
 * step no invariant is broken (one unit per slot, the focus on a unit of ours that is not removed
 * or offline, activeSlot naming it, nothing of a removed unit left). Nothing changes what the code does. */
type MbSceneCtx = ReturnType<typeof MB.scene>['ctx'];
type MbSceneLM = MbSceneCtx['legendmod'];
interface SceneAppApi {
    multiboxchange(): boolean;
    mbSelectPlayer(sl: number): boolean;
    mbSelectAdjacent(dir: number): void;
    mbRemovePlayer(sl: number): boolean;
    mbAddPlayer(): SwapUnit | null;
    mbDisable(): void;
    assignMbSlot(sl: number, v: number): void;
    selectProfile(v: number): void;
    nextProfile(): void;
    prevProfile(): void;
    ensureMbSlots(): void;
    setProfile(): void;
    _lmMbSlotsLoad(): void;
    _lmRefreshP1ProfileSkin: () => void;
    saveProfileFields: () => void;
    mbSlots: Array<number | null>;
    selectedProfile: number;
    selectedOldProfile: number;
    _lmMbAskSlot?: number;
}
interface ExtendedSceneCtx extends Omit<MbSceneCtx, 'lmMbPlayers' | 'application' | 'legendmod' | 'spects'> {
    application: MbSceneCtx['application'] & SceneAppApi;
    spects: SwapUnit[];
    lmMbPlayers: MbSceneCtx['lmMbPlayers'] & Parameters<typeof LCW.attach>[0]['lmMbPlayers'] & {
        selectPlayer?: ((t: unknown, why: string) => unknown) | undefined;
        selectWhy?: string;
        selectCount?: number;
        stateName(u: unknown): string;
        stateDrift(): number;
        get(sl: number): SwapUnit | null;
        count(): number;
    };
    lmSetMbUnit: (n: number) => void;
    legendmod: Omit<MbSceneLM, 'playerCells'> & { number: number; flushSpecsData(carry?: string): void; playerCells: Array<{ skin: string }> };
    profiles: Array<{ nick: string; color: string; skinURL: string }>;
    lmMbProfileIdx(u: unknown): number;
    lmMbSlotsPack(slots: unknown): unknown;
    localStorage: { getItem(k: string): string | null };
}
if (groups.on()) {
    for (const fullMap of [false, true]) {
        const tag = fullMap ? ' (Full Map on)' : ' (Full Map off)';
        const s = MB.scene({ players: 5, fullMap, v4: posArgs[0], sp: posArgs[1], app: true });
        MB.populate(s); s.step(2);
        const c = s.ctx as unknown as ExtendedSceneCtx, app = c.application, R = c.lmMbPlayers;
        if (!R || typeof R.checkInvariants !== 'function') { check('LC: lmMbPlayers.checkInvariants found' + tag, false); continue; }
        const broken: string[] = [], drift: string[] = [], whys = new Set<string>(), direct = new Set<string>();
        let steps = 0;
        /* SM: every focus change goes through the one selection operation (lmMbPlayers.selectPlayer):
         * lmSetMbUnit, its writer, is called outside it only by its own check (lmMbFocusCheck, a
         * focus left on a unit gone) */
        let inSel = 0;
        const sel0 = R.selectPlayer, set0 = c.lmSetMbUnit;
        if (sel0) R.selectPlayer = function (this: unknown, _t: unknown, why: string) { inSel++; whys.add(why); try { return sel0.apply(this, arguments as unknown as [unknown, string]); } finally { inSel--; } };
        c.lmSetMbUnit = function (this: unknown) {
            if (!inSel) { const st = String(new Error().stack).split('\n').slice(2, 3).join('').trim().split(' ')[1]; direct.add(st); }
            return set0.apply(this, arguments as unknown as [number]);
        };
        const at = (why: string, fn: () => void): void => {
            steps++; fn(); s.step(2); const n = R.checkInvariants(); if (n) broken.push(why + ': ' + R.invNames[R.invFirst] + ' (unit ' + R.invUnit + ')');
            /* SM: the state written where the flags change (the scene's own life start and death as spect.js) equals the derived one */
            if (R.stateDrift && R.stateDrift()) drift.push(why);
        };
        for (let k = 1; k <= 5; k++) at('select P' + k, () => app.mbSelectPlayer(k));
        for (let k = 0; k < 6; k++) at('switch key ' + k, () => app.multiboxchange());
        at('adjacent +1', () => app.mbSelectAdjacent(1));
        at('adjacent -1', () => app.mbSelectAdjacent(-1));
        at('select P3', () => app.mbSelectPlayer(3));
        at('P3 dies (in focus)', () => s.kill(3));
        at('P2 dies', () => s.kill(2));
        const dead3 = c.lmMbPlayers.stateName(s.player(3)!.unit);
        at('P3 chosen: respawn', () => app.mbSelectPlayer(3));
        at('P3 spawns', () => s.respawn(3, undefined, { background: true }));
        at('P1 dies', () => s.kill(1));
        at('P4 drops and reconnects', () => s.reconnect(4));
        const p5 = s.player(5)!.unit;
        at('select P5', () => app.mbSelectPlayer(5));
        at('P5 removed (in focus)', () => app.mbRemovePlayer(5));
        const gone = R.stateName(p5);
        at('Add Player', () => app.mbAddPlayer());
        at('switch key after the add', () => app.multiboxchange());
        at('P2 removed (dead)', () => app.mbRemovePlayer(2));
        const live3 = R.stateName(s.player(3)!.unit), p1st = R.stateName(c.legendmod);
        /* the resets to P1 are selections too (automatic, no spawn): multibox off (LM._lmMbStop,
         * 'stop') with a unit in focus, then a server change (LM.flushSpecsData, 'session') */
        at('select P3 again', () => app.mbSelectPlayer(3));
        /* #137 gap 1 CARRY: P1's socket lost (LM.flushSpecsData 'keep'): the units stay in their slots and
         * spects and keep the focus, nothing is selected, the spectators close; a server change of the same
         * game ('move'): the units stay in their slots, each drops its socket once (Spect#_lmServerMove), P1
         * takes the focus ('session'), no slot is released */
        const units0 = s.ctx.spects.filter((u): u is NonNullable<typeof u> => !!u && u.player), count0 = R.count(), focus0 = s.focus(), seln0 = R.selectCount || 0;
        const sameUnits = (): boolean => R.count() === count0 && units0.every((u) => s.ctx.spects.indexOf(u) >= 0 && (R.get(Number(u['slotId'])) as unknown) === u && !u['_lmRemoved']);
        at('P1 socket lost, units kept', () => c.legendmod.flushSpecsData('keep'));
        const keptOk = sameUnits() && s.focus() === focus0 && (R.selectCount || 0) === seln0 && !s.ctx.spects.some((u) => u && !u.player) && units0.every((u) => !u['moves']);
        at('server change, units move', () => c.legendmod.flushSpecsData('move'));
        const movedOk = sameUnits() && s.focus() === 0 && R.activeSlot === 1 && R.selectWhy === 'session' && units0.every((u) => u['moves'] === 1);
        check('CARRY (#137 gap 1) P1 socket lost: the ' + count0 + ' units keep their slots and the focus (' + focus0 + '), no selection is made, the spectators close' + tag,
            count0 > 0 && focus0 > 0 && keptOk, 'units ' + R.count() + '/' + count0 + ', focus ' + s.focus() + ', spects ' + s.ctx.spects.map((u) => u && (u.player ? 'P' : 'T') + u.number).join());
        check('    ... a server change of the same game: every unit stays in its slot and reconnects once (_lmServerMove), P1 takes the focus (session)' + tag, movedOk,
            'focus ' + s.focus() + ', why ' + R.selectWhy + ', moves ' + units0.map((u) => u['moves']).join());
        at('select P3 after the server change', () => app.mbSelectPlayer(3));
        /* STATE-12: multibox off and the server change empty the same window.spects (lmSpects) */
        const list0 = s.ctx.spects;
        at('multibox off (P3 in focus)', () => app.mbDisable());
        const sameAfterStop = s.ctx.spects === list0 && !list0.some((u) => u && u.player);
        at('server change', () => c.legendmod.flushSpecsData());
        const back1 = s.focus() === 0 && R.activeSlot === 1;
        check('    ... STATE-12: window.spects is the same array after multibox off and the server change, without units' + tag,
            sameAfterStop && s.ctx.spects === list0 && !list0.some((u) => u && u.player));
        check('LC multibox scene' + tag + ': no lifecycle invariant broken after any of the ' + steps + ' steps (switches, deaths, respawn, reconnect, removals, Add Player, multibox off, server change)',
            !broken.length && back1, broken.join('; ') + ' focus=' + s.focus());
        check('    ... states read from the flags: the dead P3 ' + dead3 + ', the living P3 ' + live3 + ', the removed P5 ' + gone + tag,
            (dead3 === 'LOBBY' || dead3 === 'DEAD_IDLE') && live3 === 'ALIVE' && gone === 'REMOVED' && p1st === 'LOBBY');
        check('    ... SM: the written lifecycle state equals the derived one after every step' + tag, !!R.stateDrift && !drift.length, drift.join('; '));
        const w = [...whys].sort().join(',');
        check('    ... SM: every selection went through lmMbPlayers.selectPlayer (' + w + '); lmSetMbUnit outside it only from lmMbFocusCheck (' + [...direct].join(',') + ')' + tag,
            !!sel0 && ['death', 'removed', 'roster', 'switch', 'stop', 'session'].every((k) => whys.has(k)) && [...direct].every((d) => d === 'lmMbFocusCheck'));
        R.selectPlayer = sel0; c.lmSetMbUnit = set0;
    }
}

/* #253 ROOT-A02-01: a unit's death commits its written state before the death's notifications
 * (Spect#terminate with _lmOwnLost's unitTable event): a playerDied listener reads the unit dead, and
 * a respawn chosen in that listener (the roster) is a legal step, not an illegal one */
if (groups.on()) {
    type DiedCtx = { LMEvents: { on(ev: string, fn: (d: { slot: number }) => void): void };
        lmMbPlayers: { stateNames: string[]; stateName(u: unknown): string; stateDrift(): number; illegalSteps?: number; illegalLast?: string };
        application: { mbSelectPlayer(slot: number): void } };
    const run = (choose: boolean): { inDied: string; after: string; illegal: number; last: string; spawns: number } => {
        const s = MB.scene({ players: 3, v4: posArgs[0], sp: posArgs[1], app: true });
        MB.populate(s); s.step(2);
        const c = s.ctx as unknown as DiedCtx, R = c.lmMbPlayers, u2 = s.player(2)!.unit as unknown as { _lmUnitState: number; spawnRequests?: number };
        let inDied = '';
        c.LMEvents.on('playerDied', (d) => {
            if (d.slot !== 2) return;
            inDied = R.stateNames[u2._lmUnitState] + '/' + R.stateName(u2);
            if (choose) c.application.mbSelectPlayer(2);
        });
        const ill0 = R.illegalSteps || 0;
        s.kill(2);
        return { inDied, after: R.stateNames[u2._lmUnitState] + '/' + R.stateName(u2) + ' drift ' + R.stateDrift(), illegal: (R.illegalSteps || 0) - ill0, last: R.illegalLast || '', spawns: +(u2.spawnRequests || 0) };
    };
    const read = run(false), chose = run(true);
    check('#253 ROOT-A02-01: inside playerDied the dead unit\'s written state is already the derived one (' + read.inDied + ')',
        read.inDied === 'DEAD_IDLE/DEAD_IDLE' && read.illegal === 0, JSON.stringify(read));
    check('    ... a respawn chosen in the playerDied listener is a legal step (no illegal step, one spawn request, written = derived after)',
        chose.illegal === 0 && chose.spawns === 1 && chose.after === 'RESPAWN_REQUESTED/RESPAWN_REQUESTED drift 0', JSON.stringify(chose));
    /* #253 ROOT-A02-03: a removal of the unit in focus is committed (REMOVED) before its focus move */
    const s = MB.scene({ players: 3, v4: posArgs[0], sp: posArgs[1], app: true });
    MB.populate(s); s.step(2);
    const c = s.ctx as unknown as DiedCtx & { application: { mbRemovePlayer(slot: number): boolean } }, R = c.lmMbPlayers;
    const u2 = s.player(2)!.unit as unknown as { _lmUnitState: number };
    c.application.mbSelectPlayer(2); s.step(2);
    let inSwap = '';
    c.LMEvents.on('multiboxSwap', () => { if (!inSwap) inSwap = R.stateNames[u2._lmUnitState] + '/' + R.stateName(u2); });
    const ill0 = R.illegalSteps || 0;
    c.application.mbRemovePlayer(2);
    check('#253 ROOT-A02-03: the focus move of a removal finds the removed unit already written REMOVED (' + inSwap + ')',
        inSwap === 'REMOVED/REMOVED' && (R.illegalSteps || 0) === ill0, inSwap + ' illegal +' + ((R.illegalSteps || 0) - ill0));
    /* #266 FX-MB-07 stage 1: a dead unit in focus (no terminate) is written REMOVED before its focus move too */
    const d = MB.scene({ players: 3, v4: posArgs[0], sp: posArgs[1], app: true });
    MB.populate(d); d.step(2);
    const dc = d.ctx as unknown as DiedCtx & { application: { mbRemovePlayer(slot: number): boolean }; multiboxPlayerEnabled: number | null };
    const du = d.player(2)!.unit as unknown as { _lmUnitState: number; number: number; active: unknown };
    d.kill(2);
    /* (the switch key's pick that met a captcha on its spawn: a dead unit holds the focus) */
    dc.multiboxPlayerEnabled = du.number;
    let deadSwap = '';
    dc.LMEvents.on('multiboxSwap', () => { if (!deadSwap) deadSwap = dc.lmMbPlayers.stateNames[du._lmUnitState] + '/' + dc.lmMbPlayers.stateName(du); });
    const dIll = dc.lmMbPlayers.illegalSteps || 0;
    dc.application.mbRemovePlayer(2);
    check('#266 FX-MB-07: the focus move of a dead unit\'s removal finds it already written REMOVED (' + deadSwap + ', active ' + du.active + ')',
        deadSwap === 'REMOVED/REMOVED' && (dc.lmMbPlayers.illegalSteps || 0) === dIll && dc.lmMbPlayers.stateDrift() === 0,
        deadSwap + ' illegal +' + ((dc.lmMbPlayers.illegalSteps || 0) - dIll) + ' drift ' + dc.lmMbPlayers.stateDrift());
}

/* #266 FX-MB-05: the dead main client's view held for a living unit (mainPlayerDeadMbActive, held at P1's
 * death beside P2) is released by the unit lifecycle (lmMbPlayers.unitTo) at the step that leaves no unit
 * living: P2's death, its lost socket, its removal. A watchdog on the main world updates released it 1.5 s
 * later. Fails on the old code (the flag stayed set). */
if (groups.on()) {
    type HeldCtx = { mainPlayerDeadMbActive?: boolean; lmMbPlayers: { setMainHeld(on: boolean, why: string): void }; application: { mbRemovePlayer(slot: number): boolean } };
    const held = (how: 'death' | 'socket' | 'remove'): string => {
        const s = MB.scene({ players: 3, v4: posArgs[0], sp: posArgs[1], app: true });
        MB.populate(s); s.step(2);
        const c = s.ctx as unknown as HeldCtx;
        s.kill(1);
        c.lmMbPlayers.setMainHeld(true, 'main death, unit lives');
        s.kill(3);
        const one = !!c.mainPlayerDeadMbActive;
        if (how === 'death') s.kill(2);
        else if (how === 'socket') s.reconnect(2, { respawn: false });
        else c.application.mbRemovePlayer(2);
        return one + '>' + !!c.mainPlayerDeadMbActive;
    };
    const d = held('death'), k = held('socket'), r = held('remove');
    check('#266 FX-MB-05: the main view held at P1\'s death stays while P2 lives (P3 dead) and is released at P2\'s death (' + d + '), lost socket (' + k + ') and removal (' + r + ')',
        d === 'true>false' && k === 'true>false' && r === 'true>false');
}

/* #266 FX-MB-06: the end of the main session (LM.flushSpecsData) selects P1 before it closes the units, so no
 * unit's close finds the focus on a unit already taken out (the read-time repair lmMbFocusCheck, counted as
 * mbFocusRepairs, moved it when a close read it). Fails on the old code (one repair). */
if (groups.on()) {
    const s = MB.scene({ players: 3, v4: posArgs[0], sp: posArgs[1], app: true });
    MB.populate(s); s.step(2);
    type FlushCtx = { lmCounters?: { inc(n: string): void }; spects: Array<{ player: boolean; closeConnection(): void } | null>;
        application: { mbSelectPlayer(slot: number): boolean }; legendmod: { flushSpecsData(carry?: string): void }; lmMbPlayers: { selectWhy?: string } };
    const c = s.ctx as unknown as FlushCtx;
    c.application.mbSelectPlayer(3); s.step(2);
    const focus0 = s.focus();
    let repairs = 0;
    c.lmCounters = { inc(n: string) { if (n === 'mbFocusRepairs') repairs++; } };
    for (const u of c.spects) {
        if (!u || !u.player) continue;
        const close = u.closeConnection;
        u.closeConnection = function (this: unknown) { vm.runInContext('lmMbFocused();', s.ctx); return close.call(this); };
    }
    c.legendmod.flushSpecsData();
    check('#266 FX-MB-06: the end of the session with P3 in focus moves the focus to P1 before any unit closes (no read-time repair during the closes)',
        focus0 > 0 && repairs === 0 && s.focus() === 0 && c.lmMbPlayers.selectWhy === 'session', JSON.stringify({ focus0, repairs, focus: s.focus(), why: c.lmMbPlayers.selectWhy }));
}

/* SM: the selection operation itself (lmMbPlayers.selectPlayer): a slot without a player refuses,
 * slot 1 / null is P1, the user's choice of a dead unit asks its respawn (application._lmMbFocus)
 * while an automatic one never spawns; mbSelectPlayer / mbSelectAdjacent are its 'roster' / 'switch' */
if (groups.on()) {
    const s = MB.scene({ players: 3, v4: posArgs[0], sp: posArgs[1], app: true });
    MB.populate(s); s.step(2);
    const c = s.ctx as unknown as ExtendedSceneCtx, app = c.application, R = c.lmMbPlayers;
    if (!R || typeof R.selectPlayer !== 'function') check('SM: lmMbPlayers.selectPlayer found', false);
    else {
        const p2 = s.player(2)!.unit!, p3 = s.player(3)!.unit!;
        const none = R.selectPlayer(5, 'roster');
        R.selectPlayer(2, 'roster'); s.step(2);
        const f2 = s.focus(), why2 = R.selectWhy;
        R.selectPlayer(null, 'api'); s.step(2);
        const f1 = s.focus();
        s.kill(3); s.step(1);
        let r3 = 0; const rs = p3.respawn; p3.respawn = function (this: typeof p3) { r3++; return rs.apply(this, arguments as unknown as []); };
        R.selectPlayer(p3, 'later'); s.step(1);
        const autoSpawn = r3;
        R.selectPlayer(3, 'roster'); s.step(1);
        p3.respawn = rs;
        check('SM selectPlayer: an empty slot refused (' + none + '), slot 2 by the roster (' + why2 + ') focuses P2, null focuses P1',
            none === false && f2 === p2.number && why2 === 'roster' && f1 === 0);
        check('    ... a dead P3: the automatic kind never spawns it (' + autoSpawn + '), the user\'s choice asks its respawn (' + r3 + ')', autoSpawn === 0 && r3 === 1);
        const n0 = R.selectCount!;
        app.mbSelectPlayer(2); const k1 = R.selectWhy;
        app.mbSelectAdjacent(1); const k2 = R.selectWhy;
        check('    ... mbSelectPlayer and mbSelectAdjacent are its thin wrappers (' + k1 + ', ' + k2 + ')', k1 === 'roster' && k2 === 'switch' && R.selectCount === n0 + 2);
        /* activeSlot is read-only: lmSetMbUnit is its one writer, a write anywhere else changes nothing */
        R.selectPlayer(2, 'roster'); s.step(1);
        const d = Object.getOwnPropertyDescriptor(R, 'activeSlot') || {}, slot0 = R.activeSlot;
        let threw = false;
        try { R.activeSlot = slot0 === 4 ? 5 : 4; } catch (_e) { threw = true; }
        const kept = R.activeSlot === slot0;
        R.selectPlayer(null, 'stop');
        check('    ... SM: lmMbPlayers.activeSlot is a getter without a setter (a write ' + (threw ? 'throws' : 'is ignored') + ', it stays ' + slot0 + '), the selection still moves it (' + R.activeSlot + ')',
            typeof d.get === 'function' && !d.set && kept && slot0 === 2 && R.activeSlot === 1);
    }
}

/* #136 LAT-02 / LAT-00: the shared 40 ms net tick (spect/net-tick.js, the real script): each run visits the
 * entries in rank order (main, units by slot, spectators, tiles), one added during a run runs from the next,
 * one removed during it does not run, a throwing entry does not stop the others (thrown after the run), a
 * tile's 100 ms runs every 80 / 120 ms (runs 3, 5, 8, 10); with a profiler capture on, the run
 * and each entry that ran are timed (tickRun / tickEntry), with none no clock is read */
if (groups.on()) {
    const ivs: Array<() => void> = [];
    const prof = { netOn: false, net: { runs: 0, entries: 0, tickRun() { this.runs++; }, tickEntry() { this.entries++; } } };
    /* clock: the time (each firing of the timer is one 40 ms slot later); reads: performance.now() calls */
    let clock = 0, reads = 0;
    const nctx: Record<string, unknown> = {
        setInterval: (fn: () => void) => { ivs.push(fn); return ivs.length; }, clearInterval: () => { ivs.length = 0; },
        performance: { now: () => { reads++; return clock; } }, Map, Error
    };
    nctx['window'] = Object.assign(nctx, { clientProfiler: prof });
    vm.createContext(nctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'spect', 'net-tick.js'), 'utf8') + '\nwindow.lmNetTick = lmNetTick;', nctx);
    const NT = nctx['lmNetTick'] as { RANK_MAIN: number; RANK_SPECT: number; RANK_TILE: number; add(fn: () => void, every: number, rank: number): number; remove(id: number): void };
    const log: string[] = [];
    const tick = (): void => { clock += 40; try { ivs[0]!(); } catch (e) { log.push('threw:' + (e as Error).message); } };
    const idTile = NT.add(() => log.push('tile'), 100, NT.RANK_TILE);
    const idP3 = NT.add(() => log.push('P3'), 40, 3);
    let idLate = 0;
    const idMain = NT.add(() => { log.push('main'); if (!idLate) idLate = NT.add(() => log.push('late'), 40, 2); }, 40, NT.RANK_MAIN);
    const idSp = NT.add(() => { log.push('spect'); throw new Error('x'); }, 40, NT.RANK_SPECT);
    const idP2 = NT.add(() => { log.push('P2'); NT.remove(idP3); }, 40, 2);
    tick();
    const run1 = log.join();
    log.length = 0; tick();
    const run2 = log.join();
    /* tile phase: 40 ms per run, runs once 100 are collected: runs 1..10 -> tile at runs 3, 5, 8, 10 (80 / 120) */
    NT.remove(idMain); NT.remove(idSp); NT.remove(idP2); NT.remove(idLate);
    const tileRuns: number[] = [];
    for (let r = 3; r <= 12; r++) { log.length = 0; tick(); if (log.includes('tile')) tileRuns.push(r); }
    prof.netOn = true;
    log.length = 0; tick(); tick();
    const timed = prof.net.runs === 2 && prof.net.entries === 1;
    prof.netOn = false;
    /* off: the firing's slot only (LAT-01), no timing */
    const c0 = reads; tick();
    const noClock = reads === c0 + 1 && prof.net.runs === 2;
    NT.remove(idTile);
    /* #309 B-DIAG-05: throwing tickEntry/tickRun never stops remaining entries in the same tick */
    {
        const hits: string[] = [];
        const idA = NT.add(() => hits.push('A'), 40, NT.RANK_MAIN);
        const idB = NT.add(() => hits.push('B'), 40, NT.RANK_SPECT);
        nctx['clientProfiler'] = {
            netOn: true,
            net: {
                tickEntry: () => { throw new Error('diag entry'); },
                tickRun: () => { throw new Error('diag run'); }
            }
        };
        log.length = 0; tick();
        NT.remove(idA); NT.remove(idB);
        check('#309 B-DIAG-05: throwing tickEntry/tickRun still runs all scheduled tick entries (' + hits.join() + ')', hits.join() === 'A,B');
    }
    check('#136 net tick: rank order (main, units by slot, spectators, tiles); added during a run runs next, removed does not run; a throw is isolated and rethrown after the run; tile every 80/120 ms; profiler times run and entries only while on',
        run1 === 'main,P2,spect,threw:x' && run2 === 'main,P2,late,spect,threw:x' && tileRuns.join() === '3,5,8,10' && timed && noClock,
        JSON.stringify({ run1, run2, tileRuns, runs: prof.net.runs, entries: prof.net.entries, noClock }));
}

/* #136 LAT-01: the net tick's 40 ms slots from the timer's start, one run per slot: a frame (due) runs a
 * slot 2 ms or more after it began when no run had it, the timer's late firing for that slot does nothing,
 * each timer firing of a new slot runs (one up to 1 ms early counts for its slot), a stall is one run
 * (not made up), a throwing entry leaves due working, no run without entries */
if (groups.on()) {
    const ivs: Array<() => void> = [];
    let now = 1000;
    const dctx: Record<string, unknown> = {
        setInterval: (fn: () => void) => { ivs.push(fn); return ivs.length; }, clearInterval: () => { ivs.length = 0; },
        performance: { now: () => now }, Map, Error
    };
    dctx['window'] = Object.assign(dctx, { clientProfiler: { netOn: false } });
    vm.createContext(dctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'spect', 'net-tick.js'), 'utf8') + '\nwindow.lmNetTick = lmNetTick;', dctx);
    const NT = dctx['lmNetTick'] as { RANK_MAIN: number; add(fn: () => void, every: number, rank: number): number; remove(id: number): void; due(): boolean };
    const runs: number[] = [];
    const timer = (): void => { ivs[0]!(); };
    const flags: boolean[] = [];
    let boom = false;
    const id = NT.add(() => { runs.push(now); if (boom) { boom = false; throw new Error('x'); } }, 40, NT.RANK_MAIN);
    flags.push(NT.due());                       /* 1000: slot 0, the start: no run */
    now = 1040; timer();                        /* slot 1, on time */
    now = 1060; flags.push(NT.due());           /* slot 1 ran */
    now = 1081; flags.push(NT.due());           /* slot 2 began 1 ms ago: the timer's still */
    now = 1082; flags.push(NT.due());           /* 2 ms: the frame runs slot 2 */
    now = 1090; timer();                        /* the timer's late firing for slot 2: nothing */
    now = 1120; timer();                        /* slot 3 */
    now = 1160; timer();                        /* slot 4 */
    now = 1175; flags.push(NT.due());           /* slot 4 ran */
    now = 1290; flags.push(NT.due()); flags.push(NT.due()); /* slots 5 and 6 missed: slot 7 once */
    now = 1290.5; timer();                      /* the timer's firing in slot 7: nothing */
    now = 1320; timer();                        /* slot 8 */
    now = 1359.5; timer();                      /* slot 9, 0.5 ms early */
    now = 1362; flags.push(NT.due());           /* slot 9 ran */
    boom = true; now = 1402;
    let threw = false;
    try { NT.due(); } catch (_e) { threw = true; }
    now = 1442; flags.push(NT.due());           /* after a throw: due works */
    NT.remove(id);
    now = 1500; flags.push(NT.due());           /* no entries: nothing */
    check('#136 LAT-01 net tick due(): one run per 40 ms slot; a frame runs a slot 2 ms after it began when no run had it, the timer firing for that slot then does nothing, a missed slot is not made up, a throw leaves it working, no entries no run',
        runs.join() === '1040,1082,1120,1160,1290,1320,1359.5,1402,1442' && flags.join() === 'false,false,false,true,false,true,false,false,true,false' && threw,
        JSON.stringify({ runs, flags, threw }));
}

/* SM: no direct lmSetMbUnit call is left outside the selection operation (the source of the engine
 * core, spect.js and Practice): every focus change is lmMbPlayers.selectPlayer(target, why), except
 * lmSetMbUnit's own check (lmMbFocusCheck), selectPlayer itself, and an `else` fallback for a page
 * without the registry (a stand-in in a test). The runtime check above sees only the paths the
 * scene runs; this one covers the rest (connection flush, sendNick, a unit's captcha close). */
if (groups.on()) {
    const pr = read(_lmResolvePath('LMexpress/modules/practice.js'));
    const allowed = [block(v4, 'function lmMbFocusCheck('), block(v4, '    function selectPlayer(')];
    const bad: string[] = [];
    for (const [name, src] of [['engine core', v4], ['spect.js', sp], ['practice.js', pr]] as const) {
        let at = 0, prev = '';
        for (const line of src.split('\n')) {
            const t = line.trim(), pos = at;
            at += line.length + 1;
            const afterElse = /^else(?:\s+if\s*\([^)]*\))?$/.test(prev);
            prev = t;
            if (t.indexOf('lmSetMbUnit(') < 0 || /^(\*|\/\*|\/\/)/.test(t) || /function lmSetMbUnit\(/.test(t) || /^else\b|\belse lmSetMbUnit\(/.test(t) || afterElse) continue;
            if (name === 'engine core' && allowed.some((b) => b && v4.indexOf(b) <= pos && pos < v4.indexOf(b) + b.length)) continue;
            bad.push(name + ': ' + t.slice(0, 70));
        }
    }
    check('SM: no direct lmSetMbUnit call outside lmMbPlayers.selectPlayer (but lmMbFocusCheck and a fallback without the registry)',
        allowed.every(Boolean) && !bad.length, bad.join(' | '));
}

groups.at('profiles');
/* AUTH-1 (owner plan "authoritative lifecycle", step 1: observe only): profile swaps and capacity
 * changes on the multibox scene (lib/mbplayers.js, the real player calls, Full Map off and on): a
 * slot given another profile, two slots swapping theirs, P1's profile changed, a lower maximum (no
 * player closed, Add Player refused), a higher one (Add Player again), each with a living, a dead
 * and a chosen player. A profile or a maximum is no lifecycle event: no unit's written state changes
 * and after every step (lib/lifecycle-cover.js) the written state equals the derived one, no illegal
 * step, no invariant broken. */
if (groups.on()) {
    for (const fullMap of [false, true]) {
        const tag = fullMap ? ' (Full Map on)' : ' (Full Map off)';
        const s = MB.scene({ players: 4, fullMap, v4: posArgs[0], sp: posArgs[1], app: true });
        MB.populate(s); s.step(2);
        const c = s.ctx as unknown as ExtendedSceneCtx, app = c.application, R = c.lmMbPlayers;
        if (!R || typeof R.unitSync !== 'function') { check('AUTH-1: lmMbPlayers.unitSync found' + tag, false); continue; }
        const rec = LCW.attach(c), units = () => (c.spects || []).filter((u) => !!u && u.player === true);
        const states = (): string => units().map((u) => u.number + ':' + u._lmUnitState).join();
        let moved = '';
        /* a profile or maximum step: the units' written states stay as they were */
        const P = (why: string, fn: () => void): void => rec.step(why, () => { const a2 = states(); fn(); s.step(1); if (states() !== a2) moved += why + ' (' + a2 + ' > ' + states() + ') '; });
        rec.step('P3 dies, P2 chosen', () => { s.kill(3); app.mbSelectPlayer(2); s.step(2); });
        P('P2 given profile 5', () => app.assignMbSlot(2, 5));
        P('P2 and P3 swap profiles', () => { const a2 = app.mbSlots[1]!, b2 = app.mbSlots[2]!; app.assignMbSlot(2, b2); app.assignMbSlot(3, a2); });
        P('P1 takes P4\'s profile', () => app.assignMbSlot(1, app.mbSlots[3]!));
        P('P1 selectProfile', () => app.selectProfile(0));
        P('the maximum 2: none closed', () => { c['defaultmapsettings'].multiboxAmount = 2; app.ensureMbSlots(); });
        let added: SwapUnit | null = null;
        P('Add Player over the maximum: refused', () => { added = app.mbAddPlayer(); });
        const kept = units().length;
        rec.step('the maximum 6: Add Player', () => { c['defaultmapsettings'].multiboxAmount = 6; app.ensureMbSlots(); app.mbAddPlayer(); s.step(2); });
        P('the new slot given P2\'s profile', () => app.assignMbSlot(5, app.mbSlots[1]!));
        rec.step('P3 chosen: its respawn', () => { app.mbSelectPlayer(3); s.step(2); });
        const r = rec.report('mbswap' + tag);
        check('AUTH-1 profile swaps and capacity changes' + tag + ': no unit state changed by them' + (moved ? '' : ', none closed by a lower maximum (' + kept + '), Add Player refused over it'),
            !moved && kept === 3 && !added, moved || kept + ' ' + !!added);
        check('    ... written = derived, no illegal step, invariants 0 after each of ' + r.steps + ' steps' + tag + ' (' + LCW.summary(r) + ')', !r.problems.length, r.problems.join(' | '));
        rec.detach();
    }
}

/* Owner (MB-UI): the players' profiles are stable once playing. On the multibox scene (the real
 * player calls, Full Map off and on): Tab, a death and its respawn, a reconnect, Full Map, the
 * maximum changed, P3 removed and added again: no slot's profile changes (lmMbProfileIdx of each
 * slot, application.mbSlots), P4 keeps its slot, P3 comes back with its saved profile. */
if (groups.on()) {
    for (const fullMap of [false, true]) {
        const tag = fullMap ? ' (Full Map on)' : ' (Full Map off)';
        const s = MB.scene({ players: 4, fullMap, v4: posArgs[0], sp: posArgs[1], app: true });
        MB.populate(s); s.step(2);
        const c = s.ctx as unknown as ExtendedSceneCtx, app = c.application, R = c.lmMbPlayers;
        app.assignMbSlot(3, 2); app.assignMbSlot(4, 3);
        const idx = (): string => JSON.stringify([1, 2, 3, 4, 5, 6].map((sl) => c.lmMbProfileIdx(sl === 1 ? c.legendmod : R.get(sl) || { slotId: sl })));
        const before = idx(), slots = JSON.stringify(app.mbSlots), p4 = R.get(4);
        let moved = '';
        const S = (why: string, fn: () => void): void => { fn(); s.step(2); if (idx() !== before || JSON.stringify(app.mbSlots) !== slots) moved += why + ' (' + idx() + ' ' + JSON.stringify(app.mbSlots) + ') '; };
        S('Tab', () => app.multiboxchange());
        S('P2 dies', () => s.kill(2));
        S('P2 respawns', () => s.respawn(2));
        S('P2 reconnects', () => s.reconnect(2));
        S('the maximum 6', () => { c['defaultmapsettings'].multiboxAmount = 6; app.ensureMbSlots(); });
        S('the maximum 4', () => { c['defaultmapsettings'].multiboxAmount = 4; app.ensureMbSlots(); });
        const rm = app.mbRemovePlayer(3);
        app.ensureMbSlots();
        const gone = idx(), p4kept = R.get(4) === p4;
        c['defaultmapsettings'].multiboxAmount = 6;
        const back = app.mbAddPlayer();
        s.step(2);
        check('MB-UI stable profiles' + tag + ': Tab, a death, its respawn, a reconnect and the maximum changed reassign nothing (' + before + ')', !moved && before === '[0,1,2,3,-1,-1]', moved);
        check('    ... P3 removed: its saved profile kept (read by slot), P4 untouched; added again: P3 plays it again' + tag + ' (' + gone + ')',
            rm === true && gone === before && p4kept && !!back && back.slotId === 3 && c.lmMbProfileIdx(back) === 2 && idx() === before);
    }
}

/* #77: ordinary profile selection promotes to P1 and shifts P2-P6 in most-recent-selection order;
 * explicit right-click (assignMbSlot) and pending Add Player (_lmMbAskPick) keep their contracts. */
if (groups.on()) {
    for (const fullMap of [false, true]) {
        const tag = fullMap ? ' (Full Map on)' : ' (Full Map off)';
        const s = MB.scene({ players: 6, fullMap, v4: posArgs[0], sp: posArgs[1], app: true });
        MB.populate(s); s.step(2);
        const c = s.ctx as unknown as ExtendedSceneCtx, app = c.application, R = c.lmMbPlayers, rec = LCW.attach(c);
        while (c.profiles.length < 8) { const i = c.profiles.length; c.profiles.push({ nick: 'prof' + i, color: '#00000' + i, skinURL: 'skin' + i }); }
        c.legendmod.playerCells = [{ skin: 'srv1' }];
        app.ensureMbSlots();
        const ref = [0, 0, 0, 0, 0, 0], savedP1: number[] = [];
        const origP1Ref = app._lmRefreshP1ProfileSkin;
        app._lmRefreshP1ProfileSkin = function (this: unknown) { ref[0]++; return origP1Ref.apply(this, arguments as unknown as []); };
        for (let sl = 2; sl <= 6; sl++) {
            const u = R.get(sl)!;
            u._lmRefreshProfileSkin = () => { ref[sl - 1]++; };
        }
        app.saveProfileFields = function (this: SceneAppApi) { savedP1.push(this.selectedProfile); };
        const snapConn = (): string => [2, 3, 4, 5, 6].map((sl) => {
            const u = R.get(sl) as unknown as { connects: number; spawnRequests: number; _lmUnitState: number };
            return u.connects + ':' + u.spawnRequests + ':' + u._lmUnitState;
        }).join(',');
        const beforeConn = snapConn(), startFocus = R.activeSlot;
        const idxs = (): number[] => [1, 2, 3, 4, 5, 6].map((sl) => c.lmMbProfileIdx(sl === 1 ? c.legendmod : R.get(sl)));
        const tileIdxs = (): number[] => s.tiles.map((t) => c.lmMbProfileIdx(t.unit));
        const runStep = (why: string, fn: () => void) => {
            ref.fill(0); savedP1.length = 0;
            rec.step(why, () => { fn(); s.step(1); });
            return {
                /* #240: the six live players' slots; with 8 profiles there are 8 slots; the most-recent shift stays P1..P6 (grid order fix): the evicted P6 profile is unassigned, as before #240 */
                slots: JSON.stringify(app.mbSlots.slice(0, 6)), all: JSON.stringify(app.mbSlots), look: JSON.stringify(idxs()), ref: JSON.stringify(ref),
                saved: JSON.stringify(savedP1), sel: app.selectedProfile, oldSel: app.selectedOldProfile, focus: R.activeSlot
            };
        };
        const rP6 = runStep('promote P6', () => app.selectProfile(5));
        const rNoop = runStep('repeat P1', () => app.selectProfile(5));
        const r7th = runStep('promote 7th evicts P6', () => app.selectProfile(6));
        const rP3 = runStep('promote existing P3', () => app.selectProfile(0));
        rec.step('focus P3', () => { app.mbSelectPlayer(3); s.step(2); });
        const rActiveP3 = runStep('promote P5 while P3 active', () => app.selectProfile(2));
        const rNext = runStep('nextProfile while P3 active', () => app.nextProfile());
        const rPrev = runStep('prevProfile while P3 active', () => app.prevProfile());
        const rRight = runStep('explicit right-click swap', () => app.assignMbSlot(2, 6));
        /* #146 LM-ORG-11: an explicit P1 assignment saves the outgoing P1 profile's edits (a colour
         * still waiting for its delayed save) before P1 changes, as an ordinary selection does */
        const rP1 = runStep('explicit P1 assignment', () => app.assignMbSlot(1, 4));
        check('#146 LM-ORG-11 explicit P1 assignment' + tag + ': the outgoing P1 profile\'s fields are saved to it first (once), then P1 has the new one',
            rP1.saved === '[2]' && rP1.sel === 4 && rRight.saved === '[]', JSON.stringify({ rP1, rRight: rRight.saved }));
        const lcr = rec.report('mbpromote' + tag); rec.detach();
        const uniq = (arr: Array<number | null>): boolean => arr.length === new Set(arr).size;
        check('promotion table' + tag + ': P6, P1 no-op, 7th eviction, existing P3 (unchanged slots not refreshed), active P3 unchanged focus & right-click swap',
            rP6.slots === '[5,0,1,2,3,4]' && rP6.look === rP6.slots && rP6.ref === '[1,1,1,1,1,1]' && rP6.saved === '[0]' && rP6.sel === 5 && rP6.oldSel === 0 && rP6.focus === startFocus &&
            rNoop.slots === '[5,0,1,2,3,4]' && rNoop.ref === '[0,0,0,0,0,0]' && rNoop.saved === '[]' && rNoop.focus === startFocus &&
            r7th.slots === '[6,5,0,1,2,3]' && r7th.all === '[6,5,0,1,2,3]' && r7th.look === r7th.slots && r7th.ref === '[1,1,1,1,1,1]' && r7th.saved === '[5]' && uniq(app.mbSlots) && r7th.focus === startFocus &&
            rP3.slots === '[0,6,5,1,2,3]' && rP3.look === rP3.slots && rP3.ref === '[1,1,1,0,0,0]' && rP3.saved === '[6]' && rP3.focus === startFocus &&
            rActiveP3.slots === '[2,0,6,5,1,3]' && rActiveP3.look === rActiveP3.slots && rActiveP3.ref === '[1,1,1,1,1,0]' && rActiveP3.focus === 3 &&
            rNext.slots === '[3,2,0,6,5,1]' && rNext.ref === '[1,1,1,1,1,1]' && rNext.focus === 3 &&
            rPrev.slots === '[2,3,0,6,5,1]' && rPrev.ref === '[1,1,0,0,0,0]' && rPrev.focus === 3 &&
            rRight.slots === '[2,6,0,3,5,1]' && rRight.look === rRight.slots && rRight.ref === '[0,1,0,1,0,0]' && rRight.focus === 3 &&
            snapConn() === beforeConn && R.count() === 6 && (!fullMap || tileIdxs().every((x) => x === -1)) && !lcr.problems.length,
            JSON.stringify({ rP6, rNoop, r7th, rP3, rActiveP3, rNext, rPrev, rRight, connOk: snapConn() === beforeConn, lcr: lcr.problems }));
        /* #240 grid order (owner screenshot: 15 profiles read P1 P6 P7 / P13 P5 P8 / P14 P4 P12 / P15 P11 P3 / P10 P9 P2):
         * the most-recent shift covers P1..P6 only; P7 on that had a profile get the free ones in list order (reading
         * order of the grid), a slot being made (reserved) keeps its own; nothing opens */
        if (!fullMap) {
            const sg = MB.scene({ players: 2, fullMap, v4: posArgs[0], sp: posArgs[1], app: true });
            const cg = sg.ctx as unknown as ExtendedSceneCtx, ag = cg.application, Rg = cg.lmMbPlayers;
            while (cg.profiles.length < 15) { const i = cg.profiles.length; cg.profiles.push({ nick: 'prof' + i, color: '#00000' + (i % 10), skinURL: 'skin' + i }); }
            /* the screenshot: profile k holds slot P(s[k]); as slots -> profiles */
            const shot = [1, 6, 7, 13, 5, 8, 14, 4, 12, 15, 11, 3, 10, 9, 2], slots: number[] = [];
            shot.forEach((sl, k) => { slots[sl - 1] = k; });
            ag.mbSlots = slots; ag.selectedProfile = 0; ag.selectedOldProfile = 14;
            const unitsBefore = Rg.count();
            ag.selectProfile(3);
            const after = JSON.stringify(ag.mbSlots);
            const resv = (Rg as unknown as { reserved: number[] }).reserved;
            resv[9] = 1;
            ag.selectProfile(9);
            const kept = JSON.stringify(ag.mbSlots);
            resv[9] = 0;
            check('#240 grid order: P1..P6 most recent (3, then the old P1..P6), P7..P15 the free profiles in list order; a slot being made keeps its own; nothing opens',
                after === '[3,0,14,11,7,4,1,2,5,6,8,9,10,12,13]' && kept === '[9,3,0,14,11,7,1,2,5,4,6,8,10,12,13]' && Rg.count() === unitsBefore, after + ' | ' + kept);
        }
        /* default 2 -> promote -> add P3, pending Add Player (_lmMbAskPick) unchanged, storage reload preserves order */
        const s2 = MB.scene({ players: 2, fullMap, v4: posArgs[0], sp: posArgs[1], app: true });
        const c2 = s2.ctx as unknown as ExtendedSceneCtx, a2 = c2.application;
        while (c2.profiles.length < 8) { const i = c2.profiles.length; c2.profiles.push({ nick: 'prof' + i, color: '#00000' + i, skinURL: 'skin' + i }); }
        a2.ensureMbSlots();
        a2.selectProfile(4);
        const prom2 = JSON.stringify(a2.mbSlots);
        c2['defaultmapsettings'].multiboxAmount = 6;
        const u3 = a2.mbAddPlayer();
        const sAsk = MB.scene({ players: 2, fullMap, v4: posArgs[0], sp: posArgs[1], app: true });
        const cAsk = sAsk.ctx as unknown as ExtendedSceneCtx, aAsk = cAsk.application;
        aAsk.ensureMbSlots();
        cAsk['defaultmapsettings'].multiboxAmount = 6;
        aAsk._lmMbAskSlot = 3;
        aAsk.selectProfile(5);
        const askPick = JSON.stringify([aAsk.mbSlots, aAsk.selectedProfile, aAsk._lmMbAskSlot, cAsk.lmMbPlayers.count()]);
        const sLoad = MB.scene({ players: 1, fullMap, v4: posArgs[0], sp: posArgs[1], app: true });
        const cl = sLoad.ctx as unknown as ExtendedSceneCtx, al = cl.application;
        while (cl.profiles.length < 8) { const i = cl.profiles.length; cl.profiles.push({ nick: 'prof' + i, color: '#00000' + i, skinURL: 'skin' + i }); }
        cl.localStorage = { getItem: (k: string) => (k === 'lmMbProfileSlots' ? JSON.stringify(cl.lmMbSlotsPack(app.mbSlots)) : null) };
        vm.runInContext(v4.slice(v4.indexOf('function readLocalStorageJSON('), v4.indexOf('/* ─── Persistent Skin & Audio Storage')) + '\n' +
            block(v4, 'function lmMbSlotsPack(') + '\n' + block(v4, 'function lmMbSlotsRead(') + '\n' +
            'application._lmMbSlotsLoad = ({ ' + block(v4, '        _lmMbSlotsLoad(adopt, stored) {')!.slice(8) + ' })._lmMbSlotsLoad;', cl);
        al.selectedProfile = app.selectedProfile; al.selectedOldProfile = app.selectedOldProfile;
        al._lmMbSlotsLoad();
        al.setProfile();
        check('promotion default 2 / Add Player / pending picker / reload' + tag,
            prom2 === '[4,0,1]' && !!u3 && u3.slotId === 3 && c2.lmMbProfileIdx(u3) === 1 && JSON.stringify(a2.mbSlots) === '[4,0,1]' &&
            askPick === '[[0,1,5],0,0,3]' && JSON.stringify(al.mbSlots) === JSON.stringify(app.mbSlots),
            JSON.stringify({ prom2, a2Slots: a2.mbSlots, askPick, loaded: al.mbSlots, expected: app.mbSlots }));
    }
}

/* Owner report 2026-12-15: a profile chosen in the menu (setProfile: the arrows, a circle, the slot menu)
 * is P1's identity (ogarcopythelb: nick, tag, skin, colour) at once while P1 does not play, as at load;
 * it was taken only by the next Spectate or Play (setPlayerSettings). A living P1, and a dead P1 while a
 * Multibox player of ours lives, keep theirs; nothing is sent, opened or spawned. */
if (groups.on()) {
    const setProfileSrc = block(v4, '        setProfile(allocated) {'), identSrc = block(v4, '        _lmProfileIdentity(keepUnits) {');
    if (!setProfileSrc || !identSrc) check('profile pick: setProfile and _lmProfileIdentity found', false);
    else {
        const jq = (): Record<string, unknown> => { const o: Record<string, unknown> = {}; for (const k of ['val', 'colorpicker', 'removeClass', 'addClass']) o[k] = () => o; return o; };
        const pctx: Record<string, unknown> = {
            $: jq, ogario: { play: false }, unitLives: false, sends: 0,
            profiles: [0, 1, 2, 3].map((i) => ({ nick: 'n' + i, clanTag: 't' + i, skinURL: 's' + i, color: '#00000' + i })),
            ogarcopythelb: { nick: 'n0', clanTag: 't0', skinURL: 's0', color: '#000000' }
        };
        pctx['lmDeathScope'] = () => (pctx['unitLives'] ? 'unit' : 'all');
        vm.createContext(pctx);
        vm.runInContext('var application = { selectedProfile: 0, setSkinPreview() { }, _lmProfileLabels() { }, ensureMbSlots() { }, _lmPublishMbAllocation() { },\n' +
            ' setPlayerSettings() { sends++; }, sendPlayerUpdate() { sends++; }, connect() { sends++; },\n' + setProfileSrc + ',\n' + identSrc + ' };', pctx);
        const pApp = pctx['application'] as { selectedProfile: number; setProfile(): void };
        const own = (): string => { const o = pctx['ogarcopythelb'] as Record<string, string>; return [o['nick'], o['clanTag'], o['skinURL'], o['color']].join(','); };
        pApp.selectedProfile = 2; pApp.setProfile();
        const menu = own();
        (pctx['ogario'] as { play: boolean }).play = true;
        pApp.selectedProfile = 3; pApp.setProfile();
        const alive = own();
        (pctx['ogario'] as { play: boolean }).play = false; pctx['unitLives'] = true;
        pApp.setProfile();
        const unit = own();
        pctx['unitLives'] = false;
        pApp.setProfile();
        check('profile pick (owner 2026-12-15): the chosen profile is P1\'s nick, tag, skin and colour at once in the menu; a living P1 or a living Multibox player keeps the old one; nothing sent or opened',
            menu === 'n2,t2,s2,#000002' && alive === menu && unit === menu && own() === 'n3,t3,s3,#000003' && pctx['sends'] === 0,
            JSON.stringify({ menu, alive, unit, last: own(), sends: pctx['sends'] }));
    }
}

/* #146 LM-B02: the switch keys with no unit start multibox (application._lmMbStartResult, the real
 * addBox of the scene). Only a unit opened hides the menu (true); P2's profile question keeps the menu
 * it showed (true, nothing opened); a start refused (a server or room without units, no addBox, the
 * socket thrown, no slot reserved) returns false and leaves menu, Play state, focus, the in-game
 * spectator, Full Map tiles and the slots as they were. Both directions, Full Map off and on, P1
 * dead with the death menu up. The old code hid the menu and returned true for every one of them. */
if (groups.on()) {
    interface B02Ctx {
        application: { menuShown: number; menuHidden: number; mbSlots: Array<number | null>; _lmMbAskSlot?: number; _lmMbAsk?: (sl: number) => void;
            showMenu(): void; multiboxchange(): boolean; multiboxback(): boolean };
        legendmod: { play: boolean; calls: string[] };
        lmMbPlayers: { count(): number; reserved: Record<number, unknown>; reserve(): unknown };
        lmMbUnits(): unknown[];
        spects: Array<{ player: boolean } | null>;
        multiboxPlayerEnabled: number | null;
        lmSpecMode?: string;
        addBox?: unknown;
        Spect: { _lmNoUnitServer?: () => string };
        spectThrows?: boolean;
        toastr: { warning?: () => void };
    }
    const modes = ['no-unit-server', 'no-addBox', 'socket-throws', 'no-slot', 'profile-pending', 'created'] as const;
    const bad: string[] = [];
    let cases = 0;
    for (const fullMap of [false, true]) {
        for (const key of ['multiboxchange', 'multiboxback'] as const) {
            for (const mode of modes) {
                const s = MB.scene({ players: 1, fullMap, v4: posArgs[0], sp: posArgs[1], app: true });
                const c = s.ctx as unknown as B02Ctx, app = c.application, R = c.lmMbPlayers;
                c.toastr.warning = () => { };
                c.legendmod.play = false; /* P1 dead, the death menu up */
                c.lmSpecMode = 'ingame';
                app.menuShown = 0; app.menuHidden = 0;
                if (mode === 'no-unit-server') c.Spect._lmNoUnitServer = () => 'server';
                if (mode === 'no-addBox') c.addBox = undefined;
                if (mode === 'socket-throws') c.spectThrows = true;
                if (mode === 'no-slot') R.reserve = () => null;
                if (mode === 'profile-pending') {
                    app.mbSlots = [0];
                    app._lmMbAsk = function (sl: number) { this._lmMbAskSlot = sl; this.showMenu(); };
                }
                const tiles0 = c.spects.filter((u) => u && !u.player).length, focus0 = c.multiboxPlayerEnabled;
                const ret = app[key]();
                const units = c.lmMbUnits().length, tiles = c.spects.filter((u) => u && !u.player).length;
                const reserved = [2, 3, 4, 5, 6].some((sl) => R.reserved[sl]);
                const specOff = c.legendmod.calls.indexOf('specMode:off') >= 0;
                const got = { ret, hidden: app.menuHidden, shown: app.menuShown, units, count: R.count(), reserved, play: c.legendmod.play, specOff, focus: c.multiboxPlayerEnabled, tiles, ask: app._lmMbAskSlot || 0 };
                let ok: boolean;
                if (mode === 'created') ok = ret === true && app.menuHidden === 1 && units === 1 && R.count() === 2 && c.legendmod.play && specOff && tiles === tiles0;
                else if (mode === 'profile-pending') ok = ret === true && app.menuHidden === 0 && app.menuShown === 1 && got.ask === 2 && units === 0 && R.count() === 1 && !reserved && !c.legendmod.play && !specOff && tiles === tiles0;
                else ok = ret === false && app.menuHidden === 0 && units === 0 && R.count() === 1 && !reserved && !c.legendmod.play && !specOff && c.multiboxPlayerEnabled === focus0 && tiles === tiles0;
                cases++;
                if (!ok) bad.push(key + '/' + mode + (fullMap ? '/fullmap' : '') + ' ' + JSON.stringify(got));
            }
        }
    }
    check('LM-B02 (#146): switch keys with no unit, ' + cases + ' cases (both directions, Full Map off/on, P1 dead): refused start keeps the menu and returns false, profile question pending keeps its menu, a unit opened hides it',
        cases === 24 && !bad.length, bad.join('; '));
}

/* #120: the release of held keys and mouse buttons, with the real input-handlers.js (document.onkeydown /
 * onkeyup, window.onmousedown / onmouseup and the listeners _lmInitInputHandlers adds) and stand-in
 * commands: a held command gets one keyUp whatever ends it (focus lost, the tab hidden, Cmd let go, a
 * keyup or mouseup kept from the document, a rebind while held), the late real release runs none
 * again, and the switch key neither releases a held feed nor switches again on its auto-repeat. */
if (groups.on()) {
    const ihSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'input', 'input-handlers.js'), 'utf8');
    interface IhEv { detail?: string; keyCode?: number; code?: string; emu?: boolean; which?: number; timeStamp?: number; key?: string; repeat?: boolean; shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean; target?: { tagName: string; className?: string; id?: string }; preventDefault?(): void }
    interface IhCtx extends vm.Context {
        window: IhCtx;
        document: { hidden: boolean; onkeydown?: (e: IhEv) => void; onkeyup?: (e: IhEv) => void };
        onmousedown?: (e: IhEv) => void;
        onmouseup?: (e: IhEv) => void;
        keyBlind: Record<string, boolean>;
        hotkeys: Record<string, string>;
        application: { _lmWindowBlur?: boolean };
        _lmInitInputHandlers(): void;
    }
    const ih = () => {
        const on: Record<string, Array<(e: IhEv) => void>> = {}, log: string[] = [], later: Array<() => void> = [];
        const add = (p: string) => (t: string, f: (e: IhEv) => void) => { (on[p + t] = on[p + t] || []).push(f); };
        const names: Record<number, string> = { 69: 'E', 9: 'TAB', 16: 'SHIFT', 17: 'CTRL', 91: 'META' };
        const cmd = (n: string, hold: boolean) => ({ keyDown() { log.push(n + ':down'); }, keyUp: hold ? () => { log.push(n + ':up'); } : null });
        const c = {
            console, Object, Number, String, Math, isFinite, parseFloat, log, performance: { now: () => 1000 },
            setTimeout: (f: () => void) => { later.push(f); return later.length; },
            document: { hidden: false, addEventListener: add('doc:'), activeElement: null, getElementById: () => null },
            addEventListener: add('win:'), LMEvents: { on: add('ev:') }, location: { pathname: '/' }, requestAnimationFrame: () => 0, screen: { height: 1000 },
            keyBlind: {}, hotkeys: { E: 'hk-macroFeed', TAB: 'hk-multiboxswap', 'MOUSE 4': 'hk-macroFeed' },
            hotkeysCommand: { 'hk-macroFeed': cmd('feed', true), 'hk-multiboxswap': cmd('tab', false), 'hk-other': cmd('other', true) },
            hotkeysSetup: {
                inputClassName: 'custom-key-in',
                getPressedKey: (e: IhEv) => { const n = names[e.keyCode || 0] || ''; return !n || (e.metaKey && n !== 'META') ? '' : (e.shiftKey && n !== 'SHIFT' ? 'SHIFT+' : '') + n; },
                mouseKey: (w: number) => (w === 4 ? 'MOUSE 4' : w === 1 ? 'MOUSE 1' : ''),
                setHotkey: (k: string) => { log.push('bind:' + k); }
            },
            /* touch controls on, the classifier of LMmobile.js (lmIsEmulatedMouse) stood in by the event's emu flag */
            lmIsEmulatedMouse: (e: IhEv) => !!e.emu,
            legendmod: { play: true, _lmSpecClickAt() { } }, application: { protocolMode: true, showMenu() { } }, drawRender: { resizeCanvas() { } },
            $: () => ({ is: () => false, hide() { }, length: 0 }), defaultmapsettings: {}, defaultSettings: {}, ogario: {}
        } as unknown as IhCtx;
        c.window = c;
        vm.createContext(c);
        vm.runInContext(ihSrc, c);
        c._lmInitInputHandlers();
        const tgt = { tagName: 'CANVAS', className: '' };
        const ev = (o: IhEv): IhEv => Object.assign({ target: tgt, preventDefault() { } }, o);
        return {
            c, log,
            down: (k: number, o?: IhEv) => c.document.onkeydown!(ev(Object.assign({ keyCode: k }, o))),
            up: (k: number, o?: IhEv) => c.document.onkeyup!(ev(Object.assign({ keyCode: k }, o))),
            fire: (name: string, e?: IhEv) => (on[name] || []).forEach((f) => f(e || {})),
            flush: () => { while (later.length) later.shift()!(); },
            held: () => Object.keys(c.keyBlind).filter((k) => c.keyBlind[k]).join()
        };
    };
    const cases: Array<[string, (h: ReturnType<typeof ih>) => void, string]> = [
        ['E held, the window loses focus (Alt+Tab): one feed up; the late keyup none', (h) => { h.down(69); h.fire('win:blur'); h.up(69); }, 'feed:down,feed:up'],
        ['E held, the tab hidden: one feed up; the late keyup none', (h) => { h.down(69); h.c.document.hidden = true; h.fire('doc:visibilitychange'); h.up(69); }, 'feed:down,feed:up'],
        ['E held, Cmd pressed and let go (macOS sends no E keyup): released at the Cmd keyup', (h) => { h.down(69); h.down(91, { metaKey: true }); h.up(91, { key: 'Meta' }); h.up(69); }, 'feed:down,feed:up'],
        ['E held and rebound meanwhile: its keyup ends the feed, not the new command', (h) => { h.down(69); h.c.hotkeys['E'] = 'hk-other'; h.up(69); }, 'feed:down,feed:up'],
        ['E held, Shift pressed, E let go with Shift down: the feed ends once', (h) => { h.down(69); h.down(16, { shiftKey: true }); h.up(69, { shiftKey: true }); h.up(16); }, 'feed:down,feed:up'],
        ['E held, its keyup kept from the document (a dialog): the capture listener releases it once', (h) => { h.down(69); h.fire('win:keyup', { keyCode: 69 }); h.flush(); h.up(69); }, 'feed:down,feed:up'],
        ['E held, the switch key pressed and auto-repeating: one switch, the feed stays held until E goes', (h) => { h.down(69); h.down(9); h.down(9, { repeat: true }); h.up(9); h.log.push(h.held()); h.up(69); }, 'feed:down,tab:down,E,feed:up'],
        ['mouse 4 on macro feed held, focus lost: one feed up; the late mouseup none', (h) => { h.c.onmousedown!({ which: 4, target: { tagName: 'CANVAS' }, preventDefault() { } }); h.fire('win:blur'); h.c.onmouseup!({ which: 4, target: { tagName: 'CANVAS' }, preventDefault() { } }); }, 'feed:down,feed:up'],
        ['mouse 4 on macro feed held, its mouseup kept from the window: the capture listener releases it once', (h) => { h.c.onmousedown!({ which: 4, target: { tagName: 'CANVAS' }, preventDefault() { } }); h.fire('win:mouseup', { which: 4 }); h.flush(); h.fire('win:blur'); }, 'feed:down,feed:up'],
        /* the click that brings the focus back runs no command; only that first click, never one while the window had the focus */
        ['mouse 4 on macro feed, the click into an unfocused page (focus comes after its mousedown): no feed; the next click feeds', (h) => { const m = (t: number) => { h.c.onmousedown!({ which: 4, timeStamp: t, target: { tagName: 'CANVAS' }, preventDefault() { } }); h.c.onmouseup!({ which: 4, target: { tagName: 'CANVAS' }, preventDefault() { } }); }; h.fire('win:blur'); h.c.application._lmWindowBlur = true; m(1000); h.c.application._lmWindowBlur = false; h.fire('win:focus'); m(1010); }, 'feed:down,feed:up'],
        ['mouse 4 on macro feed, the click that activates the window (focus just before its mousedown): no feed; the next click feeds', (h) => { const m = (t: number) => { h.c.onmousedown!({ which: 4, timeStamp: t, target: { tagName: 'CANVAS' }, preventDefault() { } }); h.c.onmouseup!({ which: 4, target: { tagName: 'CANVAS' }, preventDefault() { } }); }; h.fire('win:blur'); h.fire('win:focus'); m(1000); m(1010); }, 'feed:down,feed:up'],
        ['mouse 4 on macro feed, a click 500 ms after the focus came back (Alt+Tab) and one with the focus all along: both feed', (h) => { const m = (t: number) => { h.c.onmousedown!({ which: 4, timeStamp: t, target: { tagName: 'CANVAS' }, preventDefault() { } }); h.c.onmouseup!({ which: 4, target: { tagName: 'CANVAS' }, preventDefault() { } }); }; m(900); h.fire('win:blur'); h.fire('win:focus'); m(1500); }, 'feed:down,feed:up,feed:down,feed:up'],
        /* #266 FX-INPUT-02: a hold command without a check of its own (the stand-in, as the radial menu) bound to E and mouse 4:
         * its keyUp runs once, at the last release (the release of E while mouse 4 held it ended it) */
        ['E and mouse 4 on one hold command: its keyUp at the last release only', (h) => { h.c.hotkeys['E'] = 'hk-other'; h.c.hotkeys['MOUSE 4'] = 'hk-other'; h.down(69); h.c.onmousedown!({ which: 4, target: { tagName: 'CANVAS' }, preventDefault() { } }); h.up(69); h.log.push('|'); h.c.onmouseup!({ which: 4, target: { tagName: 'CANVAS' }, preventDefault() { } }); }, 'other:down,other:down,|,other:up'],
        /* #272 HK-272-R01: an add-on button (lm-command) holds through the same press owner: let go in either order with E,
         * the keyUp runs at the last release; a replay start ends its hold with the keys, its late up runs nothing */
        ['E and an add-on button on one hold command, E let go first: its keyUp at the last release only', (h) => { h.c.hotkeys['E'] = 'hk-other'; h.down(69); h.fire('doc:lm-command', { detail: 'hk-other:down' }); h.up(69); h.log.push('|'); h.fire('doc:lm-command', { detail: 'hk-other:up' }); }, 'other:down,other:down,|,other:up'],
        ['an add-on button on macro feed held (a second down ignored), a replay starts: one feed up; the late up none', (h) => { h.fire('doc:lm-command', { detail: 'hk-macroFeed:down' }); h.fire('doc:lm-command', { detail: 'hk-macroFeed:down' }); h.fire('ev:replayStart'); h.log.push('|'); h.fire('doc:lm-command', { detail: 'hk-macroFeed:up' }); }, 'feed:down,feed:up,|'],
        /* #272 HK-272-R02: Replay Studio blocks gameplay commands across lm-command and mouse buttons identically to keydown. */
        ['during Replay Studio playback, blocked add-on and mouse gameplay commands are rejected while non-blocked commands stay active', (h) => { (h.c as unknown as Record<string, unknown>)['LMReplayStudio'] = { blocksCommand: (cmd: string) => cmd === 'hk-macroFeed' || cmd === 'hk-split' }; h.c.hotkeys['MOUSE 4'] = 'hk-macroFeed'; h.fire('doc:lm-command', { detail: 'hk-macroFeed:down' }); h.fire('doc:lm-command', { detail: 'hk-macroFeed:up' }); h.c.onmousedown!({ which: 4, target: { tagName: 'CANVAS' }, preventDefault() { } }); h.c.onmouseup!({ which: 4, target: { tagName: 'CANVAS' }, preventDefault() { } }); h.log.push('|'); h.fire('doc:lm-command', { detail: 'hk-other:down' }); h.fire('doc:lm-command', { detail: 'hk-other:up' }); }, '|,other:down,other:up'],
        /* #276 A6-IN-01: a key pressed unbound runs nothing, so its release (keyup or focus lost) releases nothing either when a
         * hold command is bound to it meanwhile */
        ['E unbound, pressed, bound to a hold command while held, let go: no release of the new command', (h) => { delete h.c.hotkeys['E']; h.down(69); h.c.hotkeys['E'] = 'hk-other'; h.up(69); }, ''],
        ['E unbound, pressed, bound to a hold command while held, the window loses focus: no release', (h) => { delete h.c.hotkeys['E']; h.down(69); h.c.hotkeys['E'] = 'hk-other'; h.fire('win:blur'); h.up(69); }, ''],
        /* #276 A6-IN-07: both Ctrl keys (one keyCode, one binding): the hold ends at the release of the last one */
        ['left Ctrl on a hold command held, right Ctrl pressed and let go: the hold stays until left Ctrl goes', (h) => { h.c.hotkeys['CTRL'] = 'hk-other'; h.down(17, { code: 'ControlLeft' }); h.down(17, { code: 'ControlRight', ctrlKey: true }); const rUp: IhEv = { keyCode: 17, code: 'ControlRight', ctrlKey: true, target: { tagName: 'CANVAS', className: '' }, preventDefault() { } }; h.fire('win:keyup', rUp); h.c.document.onkeyup!(rUp); h.flush(); h.log.push('|'); h.up(17, { code: 'ControlLeft' }); }, 'other:down,|,other:up'],
        /* DCE-25-A3-01: an intercepted physical modifier keyup may be deferred past the next press
         * of that same physical key while the other modifier keeps the logical hold alive. */
        ['deferred right Ctrl release cannot retire the new right Ctrl press while left Ctrl is held', (h) => { h.c.hotkeys['CTRL'] = 'hk-other'; h.down(17, { code: 'ControlLeft' }); h.down(17, { code: 'ControlRight', ctrlKey: true }); h.fire('win:keyup', { keyCode: 17, code: 'ControlRight', ctrlKey: true }); h.down(17, { code: 'ControlRight', ctrlKey: true }); h.flush(); h.up(17, { code: 'ControlLeft' }); h.log.push('|'); h.up(17, { code: 'ControlRight' }); }, 'other:down,|,other:up'],
        ['untracked right Ctrl release cannot end left Ctrl hold', (h) => { h.c.hotkeys['CTRL'] = 'hk-other'; h.down(17, { code: 'ControlLeft' }); h.up(17, { code: 'ControlRight' }); h.log.push('|'); h.up(17, { code: 'ControlLeft' }); }, 'other:down,|,other:up'],
        ['deferred untracked right Ctrl release cannot end a subsequent right Ctrl press', (h) => { h.c.hotkeys['CTRL'] = 'hk-other'; h.down(17, { code: 'ControlLeft' }); h.fire('win:keyup', { keyCode: 17, code: 'ControlRight' }); h.down(17, { code: 'ControlRight', ctrlKey: true }); h.flush(); h.up(17, { code: 'ControlLeft' }); h.log.push('|'); h.up(17, { code: 'ControlRight' }); }, 'other:down,|,other:up'],
        /* #276 A6-IN-12: a tap's emulated mousedown / mouseup (touch controls on) keeps a real held mouse button's press */
        ['MOUSE 1 on a hold command held by the real mouse, a tap\'s emulated mousedown and mouseup, the real mouseup: one release at the real one', (h) => { (h.c as unknown as Record<string, unknown>)['LM_TOUCH_CONTROLS'] = true; h.c.hotkeys['MOUSE 1'] = 'hk-other'; const m = (down: boolean, emu: boolean) => (down ? h.c.onmousedown! : h.c.onmouseup!)({ which: 1, emu, target: { tagName: 'CANVAS' }, preventDefault() { } }); m(true, false); m(true, true); m(false, true); h.log.push('|'); m(false, false); }, 'other:down,|,other:up'],
        /* DCE-25-A3-05: the pointer classifier uses mutable touch/pointer state, so capture must own
         * its original result even if the pointer source changes before the deferred release runs. */
        ...[true, false].map((emulated): [string, (h: ReturnType<typeof ih>) => void, string] => [
            'deferred mouseup retains capture-time source, emulated=' + emulated,
            (h) => {
                const c = h.c as unknown as Record<string, unknown>;
                c['LM_TOUCH_CONTROLS'] = true; h.c.hotkeys['MOUSE 1'] = 'hk-other';
                let classified = false; c['lmIsEmulatedMouse'] = () => classified;
                const e = { which: 1, target: { tagName: 'CANVAS' }, preventDefault() { } };
                h.c.onmousedown!(e); classified = emulated; h.fire('win:mouseup', e);
                classified = !emulated; h.flush(); h.log.push('|');
                classified = false; h.c.onmouseup!(e);
            }, emulated ? 'other:down,|,other:up' : 'other:down,other:up,|'
        ]),
        /* DCE-25-A3-07: an intercepted keyup is retired before a new physical press. */
        ['deferred keyup, rebind, new physical press before cleanup: both commands release once', (h) => { h.down(69, { code: 'KeyE' }); h.fire('win:keyup', { keyCode: 69, code: 'KeyE' }); h.c.hotkeys['E'] = 'hk-other'; h.down(69, { code: 'KeyE' }); h.flush(); h.log.push('|'); h.up(69, { code: 'KeyE' }); }, 'feed:down,feed:up,other:down,|,other:up'],
        ['both modifier releases deferred, new press before cleanup: old hold ends before new one', (h) => { h.c.hotkeys['CTRL'] = 'hk-other'; h.down(17, { code: 'ControlLeft' }); h.down(17, { code: 'ControlRight' }); h.fire('win:keyup', { keyCode: 17, code: 'ControlLeft' }); h.fire('win:keyup', { keyCode: 17, code: 'ControlRight' }); h.down(17, { code: 'ControlRight' }); h.flush(); h.log.push('|'); h.up(17, { code: 'ControlRight' }); }, 'other:down,other:up,other:down,|,other:up'],
        ['ordinary captured keyup delivered to document before new press: callback releases nothing twice', (h) => { h.down(69, { code: 'KeyE' }); const e: IhEv = { keyCode: 69, code: 'KeyE' }; h.fire('win:keyup', e); h.c.document.onkeyup!(e); h.down(69, { code: 'KeyE' }); h.flush(); h.log.push('|'); h.up(69, { code: 'KeyE' }); }, 'feed:down,feed:up,feed:down,|,feed:up'],
        /* DCE-25-A3-06: an intercepted real release must retire its own command even when
         * a subsequent physical press (possibly rebound) arrives before deferred cleanup. */
        ['deferred mouseup, rebind, new press before cleanup: both commands release once', (h) => {
            const e = () => ({ which: 4, target: { tagName: 'CANVAS' }, preventDefault() { } });
            h.c.onmousedown!(e()); h.fire('win:mouseup', e());
            h.c.hotkeys['MOUSE 4'] = 'hk-other'; h.c.onmousedown!(e()); h.flush();
            h.log.push('|'); h.c.onmouseup!(e());
        }, 'feed:down,feed:up,other:down,|,other:up'],
        ['deferred mouseup then blur, new press before cleanup: old callback cannot release new press', (h) => {
            const e = () => ({ which: 4, target: { tagName: 'CANVAS' }, preventDefault() { } });
            h.c.onmousedown!(e()); h.fire('win:mouseup', e()); h.fire('win:blur');
            h.c.hotkeys['MOUSE 4'] = 'hk-other'; h.c.onmousedown!(e()); h.flush();
            h.log.push('|'); h.c.onmouseup!(e());
        }, 'feed:down,feed:up,other:down,|,other:up'],
        /* #276 A6-IN-16: a bare Ctrl on a hotkey field is bound when it is let go alone: Alt pressed meanwhile ends that */
        ['Ctrl then Alt on a hotkey field, Alt let go first, then Ctrl: nothing bound; Ctrl alone: CTRL bound', (h) => { const fld = { tagName: 'INPUT', className: 'custom-key-in', id: 'hk-other' }; h.down(17, { target: fld, code: 'ControlLeft' }); h.down(18, { target: fld, ctrlKey: true, altKey: true, code: 'AltLeft' }); h.up(18, { target: fld, ctrlKey: true, code: 'AltLeft' }); h.up(17, { target: fld, code: 'ControlLeft' }); h.log.push('|'); h.down(17, { target: fld, code: 'ControlLeft' }); h.up(17, { target: fld, code: 'ControlLeft' }); }, '|,bind:CTRL']
    ];
    const bad: string[] = [];
    for (const [name, run, want] of cases) {
        const h = ih();
        run(h);
        if (h.log.join() !== want || h.held()) bad.push(name + ' [' + h.log.join() + ' held ' + h.held() + ']');
    }
    check('#120 held keys and mouse buttons (real input-handlers.js): ' + cases.length + ' release paths each end the held command once, nothing left held', bad.length === 0, bad.join('; '));

    /* The World Spectate pan (render-frame.js, the real block) follows the cursor's offset from the
     * centre; the cursor parked at an edge when the pointer left the window or the window lost the
     * focus kept the camera panning to the map border while the player was away. The real LM.init
     * listeners (world-init.js): the pointer off the page (mouseout to nothing) or the window's own
     * blur stop the pan; another element's mouseout or a field's blur do not; the next mousemove
     * pans again. */
    {
        const wiSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'world', 'world-init.js'), 'utf8');
        const rfSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'render', 'render-frame.js'), 'utf8').replace(/\r\n/g, '\n');
        const won: Record<string, Array<(e: unknown) => void>> = {};
        const lm: Record<string, unknown> = { releaseScanTrickInput() { }, stopLineSplit() { }, getCursorPosition() { }, sendPosition() { } };
        const wc: Record<string, unknown> = {
            console, navigator: { userAgent: 'Chrome' }, document: { body: {}, addEventListener() { } }, legendmod: lm,
            lmNetTick: { RANK_MAIN: 0, add: () => 1, remove() { } },
            addEventListener: (t: string, f: (e: unknown) => void) => { (won[t] = won[t] || []).push(f); },
            _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d))
        };
        wc['window'] = wc;
        vm.createContext(wc);
        vm.runInContext(wiSrc, wc);
        (lm['init'] as () => void).call(lm);
        const wfire = (t: string, e: object) => (won[t] || []).forEach((f) => f(e));
        const move = { clientX: 1900, clientY: 540, isTrusted: true };
        const seen: string[] = [];
        const out = () => seen.push(lm['_lmPointerOut'] ? 'out' : 'in');
        wfire('mousemove', move); out();
        wfire('mouseout', { relatedTarget: {}, isTrusted: true }); out();
        wfire('mouseout', { relatedTarget: null, isTrusted: true }); out();
        wfire('mousemove', move); out();
        wfire('blur', { target: {} }); out();
        wfire('blur', { target: vm.runInContext('window', wc) }); out();
        wfire('mousemove', move); out();
        const panSrc = block(rfSrc, 'var _mbAlive = typeof lmMbLiving ===');
        const pan = panSrc ? vm.runInNewContext(testHelpers.coordSpacesSource() + '(function (LM, window, _lmF) { var targetCamX = 0, targetCamY = 0, lmMbLiving = function() { return 0; }; ' + panSrc + ' return LM._worldSpecPanX; })', {}) as (this: object, l: object, w: object, f: number) => number : null;
        const panX = (pointerOut: boolean) => pan ? pan.call({ canvasWidth: 1920, canvasHeight: 1080 }, { _isWorldSpectating: true, isLegendWorld: true, play: false,
            clientX: 1900, clientY: 540, _worldSpecPanX: 0, _worldSpecPanY: 0, _lmPointerOut: pointerOut }, { innerWidth: 1920, innerHeight: 1080 }, 1) : NaN;
        check('World Spectate: the pointer off the page or the window unfocused stops the cursor pan; another element\'s mouseout or a field\'s blur do not, the next mousemove pans again',
            seen.join() === 'in,in,out,in,in,out,in' && panX(false) > 0 && panX(true) === 0, seen.join() + ' pan ' + panX(false) + '/' + panX(true));
    }

    /* #137 gaps 6 and 7, with the real getPressedKey: Ctrl and Alt held with a key make CTRL+ALT+X (the
     * modifiers alone keep their names, CTRL+X stays CTRL+X); while playing the browser shortcuts (bare
     * Alt, F1/F3/F6/F7/F10, Ctrl+Z/D/F/G/H/S/B/L/./O/U/M/slash) are cancelled, bound or not, and a bound one
     * still runs its command; F5, F12, Ctrl+W and plain letters stay the browser's; in a text field or
     * with the menu up nothing more is cancelled. */
    const gpk = block(v4, '        getPressedKey(key) {');
    if (!gpk) check('#137 hotkeysSetup.getPressedKey found', false);
    else {
        const h = ih();
        const real = vm.runInContext('({' + gpk + '})', h.c) as { getPressedKey(e: IhEv): string };
        const hs = (h.c as unknown as { hotkeysSetup: { getPressedKey(e: IhEv): string } }).hotkeysSetup;
        hs.getPressedKey = (e) => real.getPressedKey(e);
        const C = { ctrlKey: true }, A = { altKey: true }, CA = { ctrlKey: true, altKey: true };
        const names = ([[88, CA], [88, C], [88, A], [18, CA], [17, CA], [18, A], [88, {}]] as Array<[number, IhEv]>)
            .map(([k, o]) => real.getPressedKey(Object.assign({ keyCode: k }, o))).join();
        check('#137 gap 7: CTRL+ALT+X, CTRL+X, ALT+X; Alt with Ctrl held and Ctrl with Alt held stay CTRL; ALT; X',
            names === 'CTRL+ALT+X,CTRL+X,ALT+X,CTRL,CTRL,ALT,X', names);
        h.c.hotkeys['CTRL+ALT+X'] = 'hk-other';
        h.c.hotkeys['CTRL+X'] = 'hk-multiboxswap';
        h.down(17, C); h.down(18, CA); h.down(88, CA); h.up(88, CA); h.up(18, C); h.up(17);
        h.down(17, C); h.down(88, C); h.up(88, C); h.up(17);
        check('#137 gap 7: Ctrl+Alt+X runs the CTRL+ALT+X command, not CTRL+X\'s; Ctrl+X still runs CTRL+X',
            h.log.join() === 'other:down,other:up,tab:down' && !h.held(), h.log.join() + ' held ' + h.held());
        h.c.hotkeys['F3'] = 'hk-other';
        /* the menu's state owner (#253 ROOT-A12-01: _lmMenuShownNow asks app-menu-visibility.js application._lmMenuVisibleNow) */
        let menu = false;
        (h.c as unknown as { application: { _lmMenuVisibleNow(): boolean } }).application._lmMenuVisibleNow = () => menu;
        const cancelled = (k: number, o?: IhEv): boolean => {
            let n = 0;
            h.c.document.onkeydown!(Object.assign({ keyCode: k, target: { tagName: 'CANVAS', className: '' }, preventDefault() { n++; } }, o));
            h.c.document.onkeyup!(Object.assign({ keyCode: k, target: { tagName: 'CANVAS', className: '' }, preventDefault() { } }, o));
            return n > 0;
        };
        const keys: Array<[string, number, IhEv]> = [['F1', 112, {}], ['F3', 114, {}], ['F6', 117, {}], ['F7', 118, {}], ['F10', 121, {}], ['Alt', 18, A],
            ['Ctrl+F', 70, C], ['Ctrl+D', 68, C], ['Ctrl+S', 83, C], ['Ctrl+.', 190, C], ['Ctrl+/', 191, C], ['F7 repeat', 118, { repeat: true }]];
        const free: Array<[string, number, IhEv]> = [['F5', 116, {}], ['F12', 123, {}], ['Ctrl+W', 87, C], ['F', 70, {}], ['Ctrl+Alt+F', 70, CA]];
        h.log.length = 0;
        const playBad = keys.filter(([, k, o]) => !cancelled(k, o)).map(([n]) => n).concat(free.filter(([, k, o]) => cancelled(k, o)).map(([n]) => n + ' (not listed)'));
        check('#137 gap 6: playing, ' + keys.length + ' browser shortcuts cancelled, F5/F12/Ctrl+W/F/Ctrl+Alt+F not; bound F3 still runs',
            !playBad.length && h.log.join() === 'other:down,other:up', playBad.join() + ' log ' + h.log.join());
        const inField = keys.filter(([, k, o]) => cancelled(k, Object.assign({ target: { tagName: 'INPUT', className: 'chat' } }, o))).map(([n]) => n);
        menu = true;
        const inMenu = keys.filter(([n, k, o]) => n !== 'F3' && cancelled(k, o)).map(([n]) => n);
        check('#137 gap 6: in a text field and with the menu up the shortcuts stay the browser\'s', !inField.length && !inMenu.length, 'field ' + inField.join() + ' menu ' + inMenu.join());
    }
}

groups.at('views');
/* Full Map and the in-game spectator are for every player (owner 2026-12-07): with no licence
 * (proLicenceUID null) and no nick or clan tag read at all, the real _lmSpecSetMode and addSpect of
 * spectator/spect-controller.js turn the in-game spectator and Full Map on, show their buttons and
 * open the spectators (the licence gate refused both and hid the buttons) */
if (groups.on()) {
    const scSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'spectator', 'spect-controller.js'), 'utf8');
    const dom: string[] = [], toasts: string[] = []; let notice = { isConnected: false };
    let reconciles = 0;
    interface SpecLm extends Record<string, unknown> {
        _lmSpecSetMode(mode: string): void;
        addSpect(): void;
    }
    const lmo = { serverType: 'agario', mapOffsetFixed: false, integrity: true, gameMode: ':ffa', ws: 'wss://live.example' } as unknown as SpecLm;
    const sc: Record<string, unknown> = {
        console, Date, Math, proLicenceUID: null, lmSpecMode: 'off', spects: [], legendmod: lmo,
        _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)),
        lmSpects: { retain: () => undefined }, lmMbSyncExists: () => false,
        lmWorldDom: (op: string, noSp?: boolean) => { dom.push(op + (noSp ? ':noSp' : '')); return op === 'specShow'; },
        lmFullMapTilePlan: () => ({ tiles: [0, 1, 2] }),
        $: () => { throw new Error('the nick / clan tag is read'); },
        toastr: { warning: (m: string) => { toasts.push(m); notice = { isConnected: true }; return [notice]; }, error: (m: string) => toasts.push(m) },
        lmT: (k: string) => k
    };
    sc['window'] = sc;
    vm.createContext(sc);
    vm.runInContext(scSrc, sc, { filename: 'spect-controller.js' });
    lmo['_lmSpecReconcile'] = () => { reconciles++; return 0; };
    lmo._lmSpecSetMode('ingame');
    const ingame = sc['lmSpecMode'] === 'ingame' && sc['ingameSpectator'] === true;
    lmo._lmSpecSetMode('full');
    const full = sc['lmSpecMode'] === 'full' && sc['fullSpectator'] === true;
    lmo.addSpect();
    check('spectators for everyone: no licence, no clan tag: the in-game spectator and Full Map turn on (real _lmSpecSetMode), addSpect shows the buttons and opens them, no toast, no gate left',
        ingame && full && sc['lmSpecMode'] === 'full' && reconciles === 3 && dom.join() === 'specShow,specShow,specShow' &&
        !toasts.length && !('_lmSpecEligible' in lmo),
        JSON.stringify({ ingame, full, mode: sc['lmSpecMode'], reconciles, dom, toasts }));
    // #305: repeated refused presses never change mode or stack the same live toast.
    lmo._lmSpecSetMode('off');
    lmo['gameMode'] = ':teams';
    for (let i = 0; i < 6; i++) lmo._lmSpecSetMode('full');
    const first = toasts.length === 1 && sc['lmSpecMode'] === 'off';
    notice.isConnected = false;
    lmo._lmSpecSetMode('full');
    lmo['gameMode'] = ':teams'; lmo._lmSpecSetMode('full');
    check('#305 repeated unavailable-mode warning has one visible instance; dismissal allows another; no mode change',
        first && toasts.length === 2 && toasts.every(m => m === 'pkg.fmg4w.fullMapModeOff') && sc['lmSpecMode'] === 'off' && reconciles === 3,
        JSON.stringify({ toasts, mode: sc['lmSpecMode'], reconciles }));
}

/* #305: status presentation only, with synthetic diagnostics; no server or spectator creation. */
if (groups.on()) {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'boot', 'runtime-globals.js'), 'utf8');
    const sym = sourceAst.symbols(src, 'runtime-globals.js');
    const lm = { integrity: true, serverType: 'agario', _lmSpecLocal: () => false, _lmFullMapModeOff: () => false,
        isSocketOpen: () => true, _lmConnIs: () => true, _connectSeq: 3, _lmLbSeq: 3, _lmFullMapCrowd: false, mapOffsetFixed: true };
    const tile = (i: number, state = 'live', contributes: boolean | null = true) => ({ tile: i, state, covers: true, contributes });
    const base = { planned: 3, covering: 3, contributing: 3, live: 3, missing: 0, perTile: [tile(0), tile(1), tile(2)] };
    let health = base;
    const w = { legendmod: lm, lmSpecMode: 'full', lmFullMapHealth: () => health };
    const status = (new Function('window', sym.symbol('lmFullMapStatus') + '\nreturn lmFullMapStatus;') as (w: unknown) => () => { state: string })(w);
    const normal = status().state === 'active';
    const invalid = [ { live: 2, perTile: [tile(0), tile(1), tile(2, 'moving')] },
        { missing: 1, perTile: [tile(0), tile(0), tile(1)] }, { perTile: [tile(0), tile(1), tile(4)] },
        { perTile: [tile(0), tile(1)] }, { perTile: [tile(0), tile(1), tile(2), tile(2)] },
        { perTile: [tile(0), tile(1), tile(2, 'live', null)] }, { missing: 1 }, { contributing: 2 } ];
    const incomplete = invalid.every(p => { health = { ...base, ...p }; return status().state !== 'active'; });
    health = base; lm._lmFullMapModeOff = () => true;
    const restricted = status().state === 'unavailable';
    lm._lmFullMapModeOff = () => false; lm._lmLbSeq = 2;
    const stale = status().state === 'pending';
    lm._lmLbSeq = 3;
    const unavailable = ['sigmally', 'senpa', 'raga', 'deltio'].every(provider => {
        lm.serverType = provider; return status().state === 'unavailable';
    });
    lm.serverType = 'agario';
    const restored = status().state === 'active';
    check('#305 unsupported provider status matches existing spectator refusal even with stale integrity', unavailable && restored);
    w.lmSpecMode = 'off'; const off = status().state === 'off';
    check('#305 status rejects moving/duplicate/invalid/missing rows and incomplete contributions; preserves unavailable and pending status',
        normal && incomplete && restricted && stale && off);
}

/* #305: health reason and manual refusal agree for unsupported providers, even with stale integrity. */
if (groups.on()) {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'spect', 'fullmap-health.js'), 'utf8');
    let attempts = 0;
    const lm = { serverType: 'agario', integrity: true, _lmSpecLocal: () => false, _lmFullMapModeOff: () => false,
        isSocketOpen: () => true, _lmConnIs: () => true, _lmLbSeq: 1, _connectSeq: 1, _lmFullMapCrowd: false,
        mapOffsetFixed: true, _lmFullMapMissing: () => false };
    const failed = { player: false, tile: 0, socket: null, _lmTileState: 'failed', _reconnectAttempts: 8,
        _lmRetryPassiveConnect: () => { attempts++; return false; } };
    const w: Record<string, unknown> = { legendmod: lm, lmSpecMode: 'full', spects: [failed], _lmIsRoomUrl: () => false };
    const fc = vm.createContext({ window: w, Date, performance: { now: () => 1 }, lmFullMapTilePlan: () => ({ tiles: [0] }),
        Spect: { _lmTileGroupScope: () => {}, _lmTileGroup: { at: 0, since: 0, holdAt: 0 } } });
    vm.runInContext(src, fc);
    const health = w['lmFullMapHealth'] as () => { reason: string };
    const retry = w['lmFullMapRetry'] as () => number;
    const allRefused = ['sigmally', 'senpa', 'raga', 'deltio'].every(provider => {
        lm.serverType = provider; w['lmSpecMode'] = 'full';
        return health().reason.indexOf('private server') === 0 && retry() === 0 && attempts === 0 && failed._reconnectAttempts === 8;
    });
    lm.serverType = 'deltio'; w['lmSpecMode'] = 'ingame';
    const ordinary = { ...failed, tile: null }; w['spects'] = [ordinary];
    const refusedOrdinary = retry() === 0 && attempts === 0 && ordinary._reconnectAttempts === 8;
    check('#305 diagnostic and manual retry refusal stay consistent for unsupported providers', allRefused && refusedOrdinary);
}

/* #137 gap 2, follow views: the real LM._lmFollowSync / _lmFollowWhere of spectator/spect-controller.js
 * with the real lmFollowPlan of spect/viewport-plan.js. Where Full Map is refused (Teams; a crowded
 * FFA by this connection's leaderboard) each own living player gets 1 or 4 free spectators centred on
 * it, at most LM_FOLLOW_MAX together in slot order; they follow it, close on the next round after death or
 * when its socket goes, and close all where Full Map runs (FFA, few players) or with the option
 * off. Spectator mode changes (a multibox start turns the in-game spectator off) never close them,
 * and they are no in-game spectator or Full Map tile. */
if (groups.on()) {
    const root = path.join(__dirname, '..', '..', 'LMexpress', 'engine');
    const scSrc = fs.readFileSync(path.join(root, 'core', 'spectator', 'spect-controller.js'), 'utf8');
    const vpSrc = fs.readFileSync(path.join(root, 'spect', 'viewport-plan.js'), 'utf8');
    interface FView { staticX: number | null; staticY: number | null; player: boolean; tile: number | null; _lmFollow?: { key: string; idx: number }; closed: boolean; ingame?: boolean; closeConnection(): void }
    interface FUnit { player: true; slotId: number; slotEpoch: number; open: boolean; active: boolean; playerX: number; playerY: number; isSocketOpen(): boolean; _lmCentreOk(): boolean; closeConnection(): void }
    interface FollowLm extends Record<string, unknown> {
        gameMode: string; play: boolean; playerX: number; playerY: number; viewXTrue: number; viewYTrue: number; _lmFullMapCrowd?: boolean; _lmLbSeq: number;
        _lmFollowSync(now: number): number; _lmFollowTick?: number; _lmSpecSetMode(mode: string): void; _lmSpecReconcile(): number;
    }
    const spects: Array<FView | FUnit> = [];
    const ticks: string[] = [];
    const lmo = {
        serverType: 'agario', integrity: true, gameMode: ':teams', mapOffsetFixed: true, ws: 'wss://live.example',
        /* playerX / playerY: the camera (on P2 here: the player you control), never P1's centre (viewXTrue / viewYTrue) */
        play: true, playerCells: [{}], playerX: 1500, playerY: -1000, viewXTrue: 0, viewYTrue: 0, _connectSeq: 1, _lmLbSeq: 1, _lmFollowTick: 7,
        isSocketOpen: () => true, _lmConnIs: () => true, _lmSpecLocal: () => false
    } as unknown as FollowLm;
    const settings = { spectFollowViews: 4 };
    const sc: Record<string, unknown> = {
        console, Date, Math, Map, Set, performance, lmSpecMode: 'off', spects, legendmod: lmo, defaultmapsettings: settings,
        LM_WORLD_SIZE: 14142.135623730952, lmDisplayFlip: (v: number) => v, lmMainCentre: () => 0, lmMainScale: () => 1, lmMbSyncExists: () => false,
        _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)),
        lmSpects: {
            add: (s: FView) => { spects.push(s); return true; },
            retain: (pred: (s: FView | FUnit) => boolean) => {
                const keep = spects.filter((s) => pred(s));
                const n = spects.length - keep.length;
                spects.length = 0; spects.push(...keep);
                return n;
            }
        },
        lmNetTick: { RANK_TILE: 200, add: () => { ticks.push('add'); return 9; }, remove: () => { ticks.push('remove'); } },
        addFollowSpectator: (key: string, idx: number, x: number, y: number) => {
            const v: FView = { staticX: x, staticY: y, player: false, tile: null, _lmFollow: { key, idx }, closed: false, closeConnection() { this.closed = true; } };
            spects.push(v);
            return v;
        },
        addSpectator: () => { spects.push({ staticX: null, staticY: null, player: false, tile: null, closed: false, ingame: true, closeConnection() { this.closed = true; } }); },
        lmT: (k: string) => k, toastr: { warning() { }, error() { } }
    };
    sc['window'] = sc;
    vm.createContext(sc);
    vm.runInContext(vpSrc, sc, { filename: 'viewport-plan.js' });
    vm.runInContext(scSrc, sc, { filename: 'spect-controller.js' });
    const unit = (slot: number, epoch: number, x: number, y: number): FUnit => ({
        player: true, slotId: slot, slotEpoch: epoch, open: true, active: true, playerX: x, playerY: y,
        isSocketOpen() { return this.open; }, _lmCentreOk() { return this.active; }, closeConnection() { this.open = false; }
    });
    const views = (key?: string) => spects.filter((s): s is FView => !s.player && !!(s as FView)._lmFollow && (!key || (s as FView)._lmFollow!.key === key));
    const half = 14142.135623730952 / 2 + 8;
    const viewW = 2028.7 / 0.4, viewH = 1188.8 / 0.4;
    const bad: string[] = [];
    const want = (name: string, ok: boolean, info?: unknown) => { if (!ok) bad.push(name + (info !== undefined ? ' ' + JSON.stringify(info) : '')); };
    let t = 1000;
    const p2 = unit(2, 5, 1500, -1000), p3 = unit(3, 1, -3000, 2000);
    spects.push(p2);
    /* Teams, 4 per player: P1 and P2 get 4 each, centred on them, inside the map */
    let made = lmo._lmFollowSync(t);
    const v1 = views('p1:0'), v2 = views('u2:5:0');
    const cx = (vs: FView[]) => vs.reduce((a, v) => a + (v.staticX as number), 0) / vs.length;
    const cy = (vs: FView[]) => vs.reduce((a, v) => a + (v.staticY as number), 0) / vs.length;
    want('teams: 4 + 4 views opened', made === 8 && v1.length === 4 && v2.length === 4, { made, p1: v1.length, p2: v2.length });
    want('teams: each group centred on its player', Math.abs(cx(v1)) < 1e-6 && Math.abs(cy(v1)) < 1e-6 && Math.abs(cx(v2) - 1500) < 1e-6 && Math.abs(cy(v2) + 1000) < 1e-6, [cx(v1), cy(v1), cx(v2), cy(v2)]);
    want('teams: a 2 x 2 group overlaps by the Full Map seam', Math.abs(Math.abs((v1[1].staticX as number) - (v1[0].staticX as number)) - (viewW - 64)) < 1e-6 &&
        Math.abs(Math.abs((v1[2].staticY as number) - (v1[0].staticY as number)) - (viewH - 64)) < 1e-6, v1.map((v) => [v.staticX, v.staticY]));
    /* no in-game spectator or Full Map tile among them */
    want('follow views are no tile and no player', views().every((v) => v.tile == null && v.player === false));
    /* budget: a third player alive gets none (LM_FOLLOW_MAX 8, slot order); 1 per player: 3 views */
    spects.push(p3);
    made = lmo._lmFollowSync(t += 250);
    want('budget: P3 gets no view over LM_FOLLOW_MAX', made === 0 && views().length === 8 && views('u3:1:0').length === 0, { made, n: views().length });
    settings.spectFollowViews = 1;
    lmo._lmFollowSync(t += 250);
    want('1 per player: one view each, centred on the player', views().length === 3 && views('p1:0').length === 1 && views('u3:1:0').length === 1 &&
        views('u3:1:0')[0].staticX === -3000 && views('u3:1:0')[0].staticY === 2000, views().map((v) => [v._lmFollow!.key, v.staticX, v.staticY]));
    /* follows its player past LM_FOLLOW_STEP only; clamped inside the map at its edge */
    const one = views('p1:0')[0];
    lmo.viewXTrue = 20; lmo._lmFollowSync(t += 250);
    const still = one.staticX === 0;
    lmo.viewXTrue = 1500; lmo._lmFollowSync(t += 250);
    want('re-targeted: a small move keeps the place, a larger one moves the view', still && one.staticX === 1500 && !one.closed, one.staticX);
    lmo.viewXTrue = 7000; lmo.viewYTrue = -7000; lmo._lmFollowSync(t += 250);
    want('clamped: the view stays inside the map at its corner', Math.abs((one.staticX as number) - (half - viewW / 2)) < 1e-6 && Math.abs((one.staticY as number) + (half - viewH / 2)) < 1e-6, [one.staticX, one.staticY]);
    lmo.viewXTrue = 0; lmo.viewYTrue = 0;
    /* death: close on the first round, without waiting 5 s; surviving views stay. */
    p2.active = false;
    const p2v = views('u2:5:0')[0];
    lmo._lmFollowSync(t += 250);
    want('death: views close on first round, survivors stay', views('u2:5:0').length === 0 && p2v.closed && views('p1:0').length === 1 && views('u3:1:0').length === 1);
    p2.active = true;
    lmo._lmFollowSync(t += 250);
    const reopened = views('u2:5:0').length === 1;
    const p3v = views('u3:1:0')[0];
    p3.open = false;
    lmo._lmFollowSync(t += 250);
    want('respawn reopens; a disconnect closes at once', reopened && p3v.closed && views('u3:1:0').length === 0, { reopened });
    p3.open = true;
    lmo._lmFollowSync(t += 250);
    /* #186 MB-R06: immediate life-aware retirement on confirmed death before next 250 ms round,
     * preserving Full Map tiles, in-game spectator and surviving players' follow views */
    const p2Life1 = p2 as FUnit & { _lmLife?: number };
    p2Life1._lmLife = 1;
    lmo._lmFollowSync(t += 250);
    const fmTile: FView & { closed?: boolean } = { staticX: 0, staticY: 0, player: false, tile: 0, closed: false, closeConnection() { this.closed = true; } };
    const igKeep: FView & { ingame?: boolean; closed?: boolean } = { staticX: 0, staticY: 0, player: false, tile: null, ingame: true, closed: false, closeConnection() { this.closed = true; } };
    spects.push(fmTile, igKeep);
    const retired = (lmo as unknown as { _lmFollowRetire(k: string): number })._lmFollowRetire('u2:5:1');
    p2Life1._lmLife = 2; p2.active = true;
    lmo._lmFollowSync(t += 250);
    want('MB-R06: immediate retirement closes only dead life before tick and fresh life gets its own key',
        retired === 1 && views('u2:5:1').length === 0 && views('u2:5:2').length === 1 &&
        views('p1:0').length === 1 && views('u3:1:0').length === 1 && !fmTile.closed && !igKeep.closed,
        { retired, v21: views('u2:5:1').length, v22: views('u2:5:2').length });
    spects.splice(spects.indexOf(fmTile), 1);
    spects.splice(spects.indexOf(igKeep), 1);
    p2Life1._lmLife = 0;
    lmo._lmFollowSync(t += 250);
    /* spectator modes keep them (the in-game spectator off at a multibox start, Full Map tries) */
    lmo._lmSpecSetMode('ingame');
    lmo._lmSpecReconcile();
    const ig = spects.filter((s) => (s as FView).ingame).length;
    lmo._lmSpecSetMode('off');
    lmo._lmSpecReconcile();
    want('spectator modes never close a follow view; the in-game spectator is still exactly one', ig === 1 && views().length === 3 && views().every((v) => !v.closed) &&
        !spects.some((s) => (s as FView).ingame), { ig, n: views().length });
    /* where Full Map runs: FFA with few players closes them (the grid's place); a crowded FFA opens them */
    lmo.gameMode = ':ffa'; lmo._lmFullMapCrowd = false;
    lmo._lmFollowSync(t += 250);
    const ffa = views().length;
    lmo._lmFullMapCrowd = true;
    lmo._lmFollowSync(t += 250);
    const crowd = views().length;
    lmo._lmLbSeq = 0;
    lmo._lmFollowSync(t += 250);
    want('FFA: none where Full Map runs; a crowded server (this connection\'s count) has them; an old count does not', ffa === 0 && crowd === 3 && views().length === 0, { ffa, crowd, old: views().length });
    lmo._lmLbSeq = 1;
    lmo._lmFollowSync(t += 250);
    /* off: every view closes and the round leaves the net tick */
    settings.spectFollowViews = 0;
    const before = views();
    lmo._lmFollowSync(t += 250);
    want('off: all closed, the round stopped', before.length === 3 && before.every((v) => v.closed) && views().length === 0 && ticks.join() === 'remove' && !lmo._lmFollowTick, { n: before.length, ticks });
    check('#137 gap 2 follow views (real _lmFollowSync, lmFollowPlan): 1 or 4 per own player where Full Map is refused, budget, re-target, death cleanup, disconnect, modes, FFA, off',
        bad.length === 0, bad.join('; '));
}

/* #305 Battle Royale Full Map: official :battleroyale is enabled (while :teams stays disabled),
 * authoritative physical map extents constrain the tile plan (smaller arena opens fewer tiles),
 * safe-zone shrink does not alter bounds/plan, and drawViewPorts clips overlays to [mapMinX..mapMaxX, mapMinY..mapMaxY]. */
if (groups.on()) {
    const root = path.join(__dirname, '..', '..', 'LMexpress', 'engine');
    const scSrc = fs.readFileSync(path.join(root, 'core', 'spectator', 'spect-controller.js'), 'utf8');
    const vpSrc = fs.readFileSync(path.join(root, 'spect', 'viewport-plan.js'), 'utf8');
    const mbSrc = fs.readFileSync(path.join(root, 'core', 'world', 'map-bounds.js'), 'utf8');
    const utSrc = fs.readFileSync(path.join(root, 'spect', 'unit-transform.js'), 'utf8');
    const fnPlan = testHelpers.needBlock(fs.readFileSync(path.join(root, 'spect', 'factories.js'), 'utf8'), 'function lmFullMapTilePlan()', 'factories.js');
    const rmSrc = fs.readFileSync(path.join(root, 'core', 'render', 'render-2d-map.js'), 'utf8');
    const spects: Array<{ player: boolean; tile: number | null; staticX: number | null; staticY: number | null; closed: boolean; closeConnection(): void }> = [];
    const toasts: string[] = [];
    interface BrLm extends Record<string, unknown> {
        gameMode: string; integrity: boolean; connectionIntegrity: boolean; isLegendWorld: boolean; serverType: string;
        ws: string; _connectSeq: number; _lmLbSeq: number; _lmFullMapCrowd?: boolean | undefined; mapOffsetFixed: boolean;
        mapMinX: number; mapMinY: number; mapMaxX: number; mapMaxY: number; mapSize: number; mapOffset: number;
        leaderboard: unknown[];
        battleRoyalePhase: { phaseId: number } | null;
        _lmBorderKX?: number; _lmBorderKY?: number; battleRoyale: { players: number; state: number; joined: boolean; started: boolean; countdown: boolean; startTime: number; radius: number; targetRadius: number; maxRadius: number; shrinkTime: number; timeLeft: number; x: number; y: number; targetX: number; targetY: number; rank: Array<{ place: number; name: string }>; playerRank: number };
        _lmFullMapModeOff(): boolean; _lmFullMapWaitRound(): boolean; _lmSpecSetMode(m: string): void; _lmSpecReconcile(): number; _lmFullMapCrowdCheck(): void; setMapOffset(l: number, t: number, r: number, b: number): void;
        _lmOp176(d: DataView): void; _lmOp177(d: DataView): void; _lmOp178(d: DataView): void; _lmOp180(d: DataView): void;
        _lmProtoArenaPhase(p: unknown): void;
    }
    const pdSym = sourceAst.symbols(fs.readFileSync(path.join(root, 'core', 'world', 'packet-dispatcher.js'), 'utf8').replace(/\r\n/g, '\n'), 'packet-dispatcher.js');
    const paSym = sourceAst.symbols(fs.readFileSync(path.join(root, 'core', 'world', 'proto-arena.js'), 'utf8').replace(/\r\n/g, '\n'), 'proto-arena.js');
    const brLm = {
        gameMode: ':battleroyale', integrity: true, connectionIntegrity: true, isLegendWorld: false, serverType: 'agario',
        ws: 'wss://live.example', _connectSeq: 1, _lmLbSeq: 1, _lmFullMapCrowd: false, mapOffsetFixed: false,
        mapMinX: -7071, mapMinY: -7071, mapMaxX: 7071, mapMaxY: 7071, mapSize: 14142, mapOffset: 7071,
        leaderboard: [],
        battleRoyalePhase: null,
        battleRoyale: { players: 0, state: 0, joined: false, started: false, countdown: false, startTime: 0, radius: 4000, targetRadius: 2000, maxRadius: 4000, shrinkTime: 0, timeLeft: 0, x: 0, y: 0, targetX: 0, targetY: 0, rank: [], playerRank: 0 },
        isSocketOpen: () => true, _lmConnIs: () => true, _lmSpecLocal: () => false,
        _lmPacketStr(d: DataView, s: number) {
            let out = ''; while (s < d.byteLength) { const b = d.getUint8(s++); if (!b) return { str: out, s, cut: false }; out += String.fromCharCode(b); }
            return { str: out, s, cut: true };
        },
        _lmUiDocEvent() { }, _lmUiNotice() { },
        addSpect() { return brLm._lmSpecReconcile(); },
        handleLeaderboard() { brLm._lmFullMapCrowdCheck(); }
    } as unknown as BrLm;
    function BrSpect(this: Record<string, unknown>) {}
    BrSpect.prototype = {};
    const brCtx: Record<string, unknown> = {
        console, Date, Math, Object, Number, Array, Set, Map, setTimeout, clearTimeout, performance: { now: () => 1 },
        LM_WORLD_SIZE: 14142.135623730952, lmSpecMode: 'off', fullSpectator: false, ingameSpectator: false,
        lmFullMapLastPlan: null as null | { tiles: Array<{ index: number; x: number; y: number }>; mapW?: number; mapH?: number },
        spects, legendmod: brLm, window: null as unknown, ogario: { mapOffsetFixed: false }, LMEvents: { _has: () => false, emit() { } },
        Spect: BrSpect,
        lmCoords: { borderValid: (l: number, t: number, r: number, b: number) => Number.isFinite(l) && Number.isFinite(t) && Number.isFinite(r) && Number.isFinite(b) && r - l >= 1 && b - t >= 1 },
        _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)),
        lmSpects: {
            retain: (pred: (s: typeof spects[number]) => boolean) => {
                const keep = spects.filter(pred);
                const rem = spects.length - keep.length;
                spects.length = 0; spects.push(...keep);
                return rem;
            }
        },
        lmMbSyncExists: () => false, lmWorldDom: () => '', lmMainCentre: () => 0, lmFoodRefInvalidate: () => {},
        toastr: { warning: (m: string) => toasts.push(m), error: (m: string) => toasts.push(m) },
        lmT: (k: string) => k, Premadeletter123: 'LM', application: { escapeHTML: (v: string) => v }, defaultSettings: { bordersColor: '#ffffff' }, defaultmapsettings: {},
        drawRender: {}
    };
    brCtx['window'] = brCtx;
    brCtx['LM'] = brLm;
    vm.createContext(brCtx);
    vm.runInContext(vpSrc + '\n' + fnPlan + '\nwindow.lmFullMapTilePlan = lmFullMapTilePlan;', brCtx);
    vm.runInContext(mbSrc, brCtx);
    vm.runInContext(scSrc, brCtx);
    vm.runInContext(utSrc, brCtx);
    vm.runInContext(rmSrc, brCtx);
    const brOps = vm.runInContext('({' + [pdSym.members('_lmParseBr178'), pdSym.members('_lmOp176'), pdSym.members('_lmOp177'), pdSym.members('_lmOp178'), pdSym.members('_lmOp180'), paSym.members('_lmProtoArenaPhase')].join(',\n') + '})', brCtx) as {
        _lmParseBr178(d: DataView): unknown; _lmOp176(d: DataView): void; _lmOp177(d: DataView): void; _lmOp178(d: DataView): void; _lmOp180(d: DataView): void; _lmProtoArenaPhase(p: unknown): void;
    };
    brLm['_lmParseBr178'] = brOps._lmParseBr178;
    brLm['_lmOp176'] = brOps._lmOp176;
    brLm['_lmOp177'] = brOps._lmOp177;
    brLm['_lmOp178'] = brOps._lmOp178;
    brLm['_lmOp180'] = brOps._lmOp180;
    brLm['_lmProtoArenaPhase'] = brOps._lmProtoArenaPhase;
    brCtx['addFullSpectator'] = (idx: number) => {
        const plan = (brCtx['lmFullMapTilePlan'] as () => { tiles: Array<{ index: number; x: number; y: number }> })();
        const t = plan.tiles[idx]!;
        const s = { player: false, tile: idx, staticX: t.x, staticY: t.y, closed: false, closeConnection() { this.closed = true; } };
        spects.push(s);
        return s;
    };
    const planFn = brCtx['lmFullMapTilePlan'] as () => { cols: number; rows: number; tiles: Array<{ index: number; x: number; y: number }>; mapW?: number; mapH?: number } | null;
    /* 1. Official :battleroyale is unblocked, pre-border plan is uncached; :teams stays blocked */
    const brEnabled = brLm._lmFullMapModeOff() === false;
    brLm._lmSpecSetMode('full');
    const brModeFull = brCtx['lmSpecMode'] === 'full' && toasts.length === 0;
    const preBorderPlan = planFn();
    const uncachedPreBorder = !!preBorderPlan && preBorderPlan.tiles.length === 15 && brCtx['lmFullMapLastPlan'] === null;
    brLm.gameMode = ':teams';
    const teamsStillOff = brLm._lmFullMapModeOff() === true;
    brLm.gameMode = ':battleroyale';
    /* 2. View-rect rejection + smaller authoritative 8000x8000 BR map bounds: stays pending in lobby, activates at round start */
    brLm.setMapOffset(-2125, -1280, 2125, 1280);
    const viewRectIgnored = brLm.mapOffsetFixed === false;
    brLm.setMapOffset(-4000, -4000, 4000, 4000);
    const smallAccepted = viewRectIgnored && brLm.mapOffsetFixed === true && brLm.mapSize === 8000 && brLm.mapMinX === -4000 && brLm.mapMaxX === 4000 && brLm._lmBorderKX === 1;
    const lobbyHeld = brLm._lmFullMapWaitRound() === true && spects.length === 0;
    const mkBr177 = () => { const dv = new DataView(new ArrayBuffer(5)); dv.setUint8(0, 177); dv.setUint32(1, 1000, true); return dv; };
    brLm._lmOp177(mkBr177());
    const smallPlan = planFn();
    const smallTileCountOk = !!smallPlan && smallPlan.cols === 2 && smallPlan.rows === 3 && smallPlan.tiles.length === 6 &&
        smallPlan.tiles.every(t => t.x >= -4000 && t.x <= 4000 && t.y >= -4000 && t.y <= 4000);
    const smallOpenOk = spects.length === 6 && spects.every(s => s.tile !== null && s.tile >= 0 && s.tile < 6);
    const tileInst = Object.assign(Object.create(BrSpect.prototype), {
        player: false, tile: 0, number: 9, integrity: true, mapOffsetFixed: false, _lmOri: 'WAITING_BORDER',
        _lmSameFrame: true, _lmOriSet(st: string) { this._lmOri = st; }, _lmOriIndex() { return 0; },
        _lmXf() { return { cx: 0, cy: 0, kx: 1, ky: 1 }; }, _lmReproject() {}, detectOrientation() {}
    });
    tileInst.setMapOffset(-2125, -1280, 2125, 1280);
    const tileViewIgnored = tileInst.mapOffsetFixed === false;
    tileInst.setMapOffset(-4000, -4000, 4000, 4000);
    const tileSmallOk = tileViewIgnored && tileInst.mapOffsetFixed === true && tileInst.mapSize === 8000 && tileInst._lmKX === 1 && tileInst._lmKY === 1;
    const jitterTile = Object.assign(Object.create(BrSpect.prototype), {
        player: false, tile: 1, number: 10, integrity: true, mapOffsetFixed: false, _lmOri: 'WAITING_BORDER',
        _lmSameFrame: false, _lmOriSet(st: string) { this._lmOri = st; }, _lmOriIndex() { return 0; },
        _lmXf() { return { cx: 0, cy: 0, kx: 1, ky: 1 }; }, _lmReproject() {}, detectOrientation() {}
    });
    jitterTile.setMapOffset(-3984, -4014, 3984, 4014);
    const tileJitterScaledOk = Math.abs(jitterTile._lmKX - 8000 / 7968) < 1e-9 && Math.abs(jitterTile._lmKY - 8000 / 8028) < 1e-9;
    /* 3. Safe-zone shrink does not alter physical map bounds or tile plan */
    brLm.battleRoyale.radius = 600;
    brLm.battleRoyale.targetRadius = 300;
    const safeZonePreservesPlan = planFn() === smallPlan && brLm._lmSpecReconcile() === 0 && spects.length === 6;
    /* 4. drawViewPorts clips world viewports strictly to authoritative [mapMinX..mapMaxX, mapMinY..mapMaxY] and drops outside boxes */
    const drawnVps: Array<[string, number, number, number, number]> = [];
    const dr = brCtx['drawRender'] as Record<string, unknown>;
    dr['ctx'] = {};
    dr['drawViewport'] = (_c: unknown, name: string, a: number, b: number, c: number, d: number) => drawnVps.push([name, a, b, c, d]);
    dr['_lmViewTrim'] = () => undefined;
    dr['_lmEachView'] = (emit: (n: string, minX: number, minY: number, maxX: number, maxY: number, col: string, kind: number) => void) => {
        emit('Viewport# 1', -4500, -4500, -500, -500, '#fff', 1);
        emit('Viewport# 2', 4200, 100, 6200, 900, '#fff', 1);
        emit('P1', -4100, -200, 500, 4100, '#fff', 0);
    };
    (dr['drawViewPorts'] as (c: unknown) => void)(dr['ctx']);
    const vp1 = drawnVps.find(v => v[0] === 'Viewport# 1'), vp2 = drawnVps.find(v => v[0] === 'Viewport# 2'), vpP1 = drawnVps.find(v => v[0] === 'P1');
    const clippedOk = !!vp1 && vp1[1] === -4000 && vp1[2] === -4000 && vp1[3] === -500 && vp1[4] === -500 &&
        !vp2 && !!vpP1 && vpP1[1] === -4000 && vpP1[4] === 4000;
    /* 5. #317 BR round lifecycle: lobby/countdown stay pending, start activates once, disable while pending prevents delayed start,
     * falling population & round end/next round work cleanly */
    const mkBr178 = (players: number, state = 0) => {
        if (!state) {
            const dv = new DataView(new ArrayBuffer(3));
            dv.setUint8(0, 178);
            dv.setUint16(1, players, true);
            return dv;
        }
        const dv = new DataView(new ArrayBuffer(22));
        dv.setUint8(0, 178); dv.setUint16(1, players, true); dv.setUint16(3, 1, true);
        dv.setUint8(5, state); dv.setUint32(14, 3000, true); dv.setUint32(18, 0, true);
        return dv;
    };
    const mkBr176 = () => { const dv = new DataView(new ArrayBuffer(5)); dv.setUint8(0, 176); dv.setUint32(1, 2000, true); return dv; };
    const mkBr180 = () => { const dv = new DataView(new ArrayBuffer(11)); dv.setUint8(0, 180); dv.setUint32(1, 3, true); dv.setUint16(9, 0, true); return dv; };
    brLm._connectSeq = 2;
    brLm._lmFullMapCrowd = undefined;
    brLm.battleRoyale.started = false;
    brLm.battleRoyale.state = 0;
    brLm.battleRoyale.countdown = false;
    brLm.battleRoyalePhase = null;
    brLm._lmSpecReconcile();
    const waitPopClosed = spects.length === 0;
    brLm._lmOp178(mkBr178(90));
    const lobbyStillPending = brLm._lmLbSeq === 2 && brLm._lmFullMapCrowd === false && brLm.battleRoyale.players === 90 && spects.length === 0;
    brLm._lmOp176(mkBr176());
    const countdownStillPending = Boolean(brLm.battleRoyale.countdown) && spects.length === 0;
    /* Disable before start: delayed start packet must not open tiles */
    brLm._lmSpecSetMode('off');
    brLm._lmOp177(mkBr177());
    const disabledStartIgnored = spects.length === 0 && brCtx['lmSpecMode'] === 'off';
    /* Re-enable mid-round opens immediately */
    brLm._lmSpecSetMode('full');
    const midRoundEnabled = spects.length === 6 && brCtx['lmSpecMode'] === 'full';
    /* Falling population during active round never flaps or deactivates */
    brLm._lmOp178(mkBr178(45, 2));
    brLm._lmOp178(mkBr178(1, 2));
    const activeDropKept = brLm._lmFullMapCrowd === false && spects.length === 6;
    /* Round completion closes round spectators and preserves 'full' preference pending next round */
    brLm._lmOp180(mkBr180());
    const endClosesPreservesPref = !brLm.battleRoyale.started && brLm.battleRoyale.state === 0 && brCtx['lmSpecMode'] === 'full' && spects.length === 0;
    /* #317: eliminated mid-round (others alive): Full Map stays through the rest of the round without the ring packets,
     * and ends at the next lobby 178; the winner's result (own 1) or the last player alive ends it at once */
    brLm._lmSpecSetMode('full');
    brLm._lmOp178(mkBr178(40)); brLm._lmOp176(mkBr176()); brLm._lmOp177(mkBr177()); brLm._lmOp178(mkBr178(30, 2));
    const brAlive = spects.length === 6;
    const mkBr180Own = (own: number) => { const dv = new DataView(new ArrayBuffer(11)); dv.setUint8(0, 180); dv.setUint32(1, own, true); dv.setUint16(9, 0, true); return dv; };
    brLm._lmOp180(mkBr180Own(12));
    const diedKeepsGrid = !brLm.battleRoyale.started && brLm._lmFullMapWaitRound() === false && spects.length === 6 && brCtx['lmSpecMode'] === 'full';
    brLm._lmOp178(mkBr178(29));
    const lobbyEndsDeadHold = brLm._lmFullMapWaitRound() === true && spects.length === 0;
    brLm._lmOp176(mkBr176()); brLm._lmOp177(mkBr177()); brLm._lmOp178(mkBr178(2, 2));
    brLm._lmOp180(mkBr180Own(1));
    const winnerEnds = brLm._lmFullMapWaitRound() === true && spects.length === 0;
    brLm._lmOp176(mkBr176()); brLm._lmOp177(mkBr177()); brLm._lmOp178(mkBr178(1, 2));
    brLm._lmOp180(mkBr180Own(2));
    const lastAliveEnds = brLm._lmFullMapWaitRound() === true && spects.length === 0;
    brLm._lmOp176(mkBr176()); brLm._lmOp177(mkBr177()); brLm._lmOp178(mkBr178(20, 2)); brLm._lmOp180(mkBr180Own(9));
    brLm._connectSeq = 3;
    const newConnEnds = brLm._lmFullMapWaitRound() === true;
    brLm._connectSeq = 2;
    brLm._lmOp178(mkBr178(80));
    check('#317 Battle Royale Full Map: eliminated mid-round keeps the grid until the next lobby; winner, last alive and a new connection end it',
        brAlive && diedKeepsGrid && lobbyEndsDeadHold && winnerEnds && lastAliveEnds && newConnEnds,
        JSON.stringify({ brAlive, diedKeepsGrid, lobbyEndsDeadHold, winnerEnds, lastAliveEnds, newConnEnds, spectsLen: spects.length }));
    brLm.battleRoyale.started = false; brLm.battleRoyale.state = 0; brLm.battleRoyale.countdown = false; brLm.battleRoyale.players = 0;
    /* Truncated/malformed opcode 177 and stale/wrong-conn phaseId cannot prematurely start round */
    brLm.battleRoyale.started = false; brLm.battleRoyale.state = 0; brLm.battleRoyale.countdown = false;
    brLm.battleRoyalePhase = { phaseId: 5 }; brLm['_lmBrPhaseSeq'] = 1;
    brLm._lmSpecReconcile();
    const stalePhaseIgnored = spects.length === 0;
    brLm._lmOp177(new DataView(new ArrayBuffer(3)));
    const br177Before = JSON.stringify(brLm.battleRoyale);
    const op177Over = new DataView(new ArrayBuffer(7));
    op177Over.setUint8(0, 177); op177Over.setUint8(1, 2); op177Over.setUint16(2, 10, true); op177Over.setUint8(4, 1);
    brLm._lmOp177(op177Over);
    const malformed177Ignored = !brLm.battleRoyale.started && spects.length === 0 && JSON.stringify(brLm.battleRoyale) === br177Before;
    /* Lobby 178 clears stale phaseId >= 3; explicit pre-round phase 1/2 holds even if state leaked */
    brLm._lmProtoArenaPhase({ phaseId: 5 });
    brLm._lmOp178(mkBr178(80));
    const lobbyClearedPhase = brLm.battleRoyalePhase === null && spects.length === 0;
    brLm.battleRoyale.state = 2; brLm.battleRoyale.radius = 3000;
    brLm._lmProtoArenaPhase({ phaseId: 2 });
    const phase2Blocked = brLm._lmFullMapWaitRound() === true && spects.length === 0;
    brLm.battleRoyale.state = 0; brLm.battleRoyale.radius = 0; brLm._lmProtoArenaPhase(null);
    /* Next round: crowded lobby stays locked through 175, opens at 170 once started, stays open down to 1 */
    brLm._lmOp178(mkBr178(185));
    brLm._lmOp177(mkBr177());
    const crowdedStartLocked = brLm._lmFullMapCrowd === true && spects.length === 0;
    brLm._lmOp178(mkBr178(175, 2));
    const hysteresisHeld = brLm._lmFullMapCrowd === true && spects.length === 0;
    brLm._lmOp178(mkBr178(170, 2));
    brLm._lmOp178(mkBr178(1, 2));
    const reopenedAndKept = brLm._lmFullMapCrowd === false && spects.length === 6;
    check('#305/#317 Battle Royale Full Map: defers lobby/countdown until round start, rejects malformed/stale signals, supports mid-round & hysteresis cleanly',
        brEnabled && brModeFull && uncachedPreBorder && teamsStillOff && smallAccepted && lobbyHeld &&
        smallTileCountOk && smallOpenOk && tileSmallOk && tileJitterScaledOk && safeZonePreservesPlan && clippedOk &&
        waitPopClosed && lobbyStillPending && countdownStillPending && disabledStartIgnored && midRoundEnabled &&
        activeDropKept && endClosesPreservesPref && stalePhaseIgnored && malformed177Ignored && lobbyClearedPhase && phase2Blocked &&
        crowdedStartLocked && hysteresisHeld && reopenedAndKept,
        JSON.stringify({ brEnabled, brModeFull, uncachedPreBorder, teamsStillOff, smallAccepted, lobbyHeld, smallTileCountOk, smallOpenOk, tileSmallOk, tileJitterScaledOk, safeZonePreservesPlan, clippedOk,
            waitPopClosed, lobbyStillPending, countdownStillPending, disabledStartIgnored, midRoundEnabled, activeDropKept, endClosesPreservesPref, stalePhaseIgnored, malformed177Ignored, lobbyClearedPhase, phase2Blocked,
            crowdedStartLocked, hysteresisHeld, reopenedAndKept, spectsLen: spects.length }));
    /* BR result (opcode 180): another connection's result never shows the user's notice or touches the main state; an unknown own rank is never printed */
    {
        const brWin = brCtx['window'] as { legendmod?: unknown } | undefined;
        const mkRes = (own: number) => { const dv = new DataView(new ArrayBuffer(11)); dv.setUint8(0, 180); dv.setUint32(1, own, true); dv.setUint16(9, 0, true); return dv; };
        const notices: string[] = [];
        const lmAny = brLm as unknown as Record<string, unknown>;
        const prevNotice = lmAny['_lmUiNotice'];
        lmAny['_lmUiNotice'] = (_k: string, m: string) => { notices.push(m); };
        const mainIsWindowLm = !!brWin && brWin.legendmod === brLm;
        const other = Object.create(brLm) as typeof brLm;
        (other as unknown as Record<string, unknown>)['battleRoyale'] = JSON.parse(JSON.stringify(brLm.battleRoyale));
        const startState = (b: typeof brLm.battleRoyale) => { b.joined = true; b.started = true; b.state = 2; b.radius = 3000; b.playerRank = 0; b.rank = []; };
        startState(brLm.battleRoyale);
        const mainBefore = JSON.stringify(brLm.battleRoyale);
        other._lmOp180(mkRes(4));
        const otherNoNotice = notices.length === 0;
        const mainUntouched = JSON.stringify(brLm.battleRoyale) === mainBefore;
        const otherOwnReset = !other.battleRoyale.started && other.battleRoyale.playerRank === 4;
        brLm._lmOp180(mkRes(5));
        const mainShown = notices.length === 1 && notices[0].indexOf('brYourRank') >= 0 && brLm.battleRoyale.playerRank === 5;
        notices.length = 0;
        startState(brLm.battleRoyale);
        brLm._lmOp180(mkRes(0));
        const blankRankHidden = notices.length === 1 && notices[0].indexOf('brYourRank') < 0;
        (brLm as unknown as Record<string, unknown>)['play'] = true;
        startState(brLm.battleRoyale);
        notices.length = 0;
        brLm._lmOp180(mkRes(0));
        const playingKeepsBattle = notices.length === 0 && brLm.battleRoyale.started && brLm.battleRoyale.state === 2;
        (brLm as unknown as Record<string, unknown>)['play'] = false;
        lmAny['_lmUiNotice'] = prevNotice;
        check('BR result (180): other connection shows no notice and keeps the main state; own rank shown only when known; a playing connection keeps its battle on an unranked result',
            mainIsWindowLm && otherNoNotice && mainUntouched && otherOwnReset && mainShown && blankRankHidden && playingKeepsBattle,
            JSON.stringify({ mainIsWindowLm, otherNoNotice, mainUntouched, otherOwnReset, mainShown, blankRankHidden, playingKeepsBattle }));
    }
    /* #317 complementary stability & health diagnostics: changed BR arena border re-plans, wait-round blocks passive retry,
     * world-alive clamped tile resists false stall close, CONFLICTED timeout resets on _lmCalibrate, and health records loss/recovery. */
    const spSym2 = sourceAst.symbols(fs.readFileSync(path.join(root, 'spect.js'), 'utf8').replace(/\r\n/g, '\n'), 'spect.js');
    const usSym2 = sourceAst.symbols(fs.readFileSync(path.join(root, 'spect', 'unit-socket.js'), 'utf8').replace(/\r\n/g, '\n'), 'unit-socket.js');
    let mono2 = 2000;
    class BrFakeDate2 extends Date { static override now(): number { return mono2; } }
    Object.assign(brCtx, {
        Date: BrFakeDate2, performance: { now: () => mono2 },
        LM_CAM_FRESH_MS: 1000, LM_TILE_STALE_MS: 3000, LM_TILE_SETTLED: 4, LM_TILE_MOVING_MS: 500, LM_TILE_REFRESH_MS: 1000,
        LM_TILE_UNVERIFIED_MS: 5000, LM_TILE_CLAMP_MS: 1500, LM_TILE_CLAMP_WORLD: 64, LM_ORI: [[1, 1], [-1, 1], [1, -1], [-1, -1]],
        lmMainScale: () => 1, lmDisplayFlip: (v: number) => v, lmFoodReference: () => ({ grid: { n: 0 } }),
        lmRawToWorld: (r: number, c: number, s: number, d: number, k: number) => s * k * (r - c) + d,
        lmWorldToRaw: (w: number, c: number, s: number, d: number, k: number) => c + s * (w - d) / k
    });
    BrSpect.prototype = {
        _lmTileTo(next: string, _w: string, reason?: string) { this['_lmTileState'] = next; if (reason !== undefined) this['_lmTileReason'] = reason; return true; },
        isSocketOpen() { const s = this['socket'] as { readyState?: number } | null; return !!s && s.readyState === 1; },
        _lmTileQuarantined() { return false; }, _lmPassiveView() { return !this['player'] && this['tile'] != null; }, _lmRenewOk() { return true; },
        _lmTileSync(now?: number) {
            if (this['player']) return;
            const t = now || mono2;
            const st = (this['_lmTileStateNow'] as (n?: number) => string)(t);
            if (this['tile'] != null) (this['_lmCovSync'] as (n: number, s: string) => void)(t, st);
        }
    };
    Object.assign(BrSpect, {
        LM_TILE_RENEW_MS: 10000, LM_TILE_WORLD_GRACE_MS: 15000, LM_TILE_RENEW_GAP_MS: 1000, LM_TILE_GROUP_HOLD_MS: 10000,
        _lmTileGroup: { ws: '', seq: 0, grid: 0, at: 0, eligible: 0, silent: 0, stalled: 0, mainSilent: false, gap: false, correlated: false, since: 0, holdAt: 0, renewAt: 0 },
        _lmTileGroupScope: () => false, _lmTileGroupNow: () => (BrSpect as unknown as Record<string, unknown>)['_lmTileGroup']
    });
    const spMethods2 = ['_lmTileRaw', '_lmCamBrClamped', '_lmCamAtTarget', '_lmTileArrived', '_lmCamFresh', '_lmFresh', '_lmCoverageOk', '_lmTileStateNow', '_lmCovSync', '_lmTileTick'].map((n) => spSym2.members(n));
    vm.runInContext('_lmMergeDescriptors(Spect.prototype, {\n' + spMethods2.join(',\n') + ',\n' + usSym2.members('_lmPassiveRetryAllowed') + '});', brCtx);
    vm.runInContext(utSrc + '\n' + fs.readFileSync(path.join(root, 'spect', 'fullmap-health.js'), 'utf8'), brCtx);
    const health2 = brCtx['lmFullMapHealth'] as () => { brPending?: boolean; reason: string; perTile: Array<{ lossReason?: string; lossDurationMs?: number; losses?: number }> };
    brLm._lmOp180(mkBr180());
    brLm.setMapOffset(-5000, -5000, 5000, 5000);
    const brBoundsResizedOk = brLm.mapSize === 10000 && (planFn()?.tiles.length || 0) === 8;
    brLm.setMapOffset(-4250, -2560, 4250, 2560);
    brLm.setMapOffset(-5040, -4980, 5040, 4980);
    const prevBrBorderState = { started: brLm.battleRoyale.started, state: brLm.battleRoyale.state, radius: brLm.battleRoyale.radius };
    brLm.battleRoyale.started = true; brLm.battleRoyale.state = 2; brLm.battleRoyale.radius = 3000;
    brLm.setMapOffset(-3000, -3000, 3000, 3000);
    Object.assign(brLm.battleRoyale, prevBrBorderState);
    const brBorderFalseShiftRejectedOk = brLm.mapSize === 10000 && (planFn()?.tiles.length || 0) === 8;
    const hPending = health2();
    const healthPendingOk = hPending.brPending === true && hPending.reason.indexOf('Battle Royale') >= 0;
    const diagTile = Object.assign(Object.create(BrSpect.prototype), {
        player: false, tile: 0, number: 55, integrity: true, mapOffsetFixed: true, _lmSameFrame: false,
        mapOffsetX: 0, mapOffsetY: 0, _lmKX: 1, _lmKY: 1, fixX: 1, fixY: 1, fix3x: 0, fix3y: 0,
        staticX: -1472, staticY: -2522, viewX: 800, viewY: 800, scale: 0.4,
        _openedAt: 1000, _lmOffsetFixedAt: 1000, _lmCamAt: 2000, _lmCamMoveAt: 2000, _lmWorldAt: 2000,
        _lmTileSentAt: 2000, _lmTileChangedAt: 2000, _lmTileSentX: -1472, _lmTileSentY: -2522, _lmTileSentOn: false, _lmStallAt: 0,
        _lmOri: 'VERIFIED', _lmOriConflictAt: 0, _lmOriStreakC: -1, _lmOriStreakN: 0, _lmAnchors: [],
        closedByUser: false, ws: brLm.ws, socket: null as { readyState: number; closed: number } | null,
        sendPosition() { return false; }
    }) as Record<string, unknown> & {
        _lmTileSync(n?: number): void; _lmTileTick(n?: number): void; _lmCalibrate(n: number): void;
        _lmOriSet(s: string): void; _lmPassiveRetryAllowed(g: number): boolean;
    };
    spects.length = 0; spects.push(diagTile as unknown as typeof spects[number]);
    const waitRoundBlocksRetryOk = diagTile._lmPassiveRetryAllowed(0) === false;
    const sock2 = { readyState: 1, closed: 0, close() { sock2.closed++; sock2.readyState = 3; } };
    diagTile['socket'] = sock2;
    diagTile._lmTileSync(mono2);
    for (let s = 0; s < 14; s++) {
        mono2 += 1000;
        diagTile['_lmWorldAt'] = mono2;
        diagTile._lmTileTick(mono2);
    }
    const worldAliveNotClosedOk = (diagTile['socket'] as { closed: number }).closed === 0 && diagTile['_lmCovLossReason'] === 'camera-stale';
    diagTile['_lmCamAt'] = mono2; diagTile['viewX'] = -1472; diagTile['viewY'] = -2522;
    diagTile._lmTileSync(mono2);
    const lossRecoveredTelemetryOk = diagTile['_lmCovLossReason'] === '' && (diagTile['_lmCovLosses'] as number) === 1 && (diagTile['_lmLastLossDurationMs'] as number) >= 12000;
    diagTile['_lmCamAt'] = mono2; diagTile['viewX'] = 800; diagTile['viewY'] = 800; diagTile['_lmUnfreshAt'] = 0; diagTile['_lmStallAt'] = 0;
    for (let s = 0; s < 30 && sock2.closed === 0; s++) {
        mono2 += 1000;
        diagTile['_lmWorldAt'] = mono2;
        diagTile._lmTileTick(mono2);
    }
    const worldAliveBoundedCloseOk = sock2.closed === 1;
    diagTile._lmOriSet('CONFLICTED');
    diagTile['_lmOriConflictAt'] = mono2 - 10500;
    diagTile._lmCalibrate(mono2);
    const conflictTimeoutResetOk = diagTile['_lmOri'] === 'PROVISIONAL';
    check('#317 Battle Royale telemetry, resized arena border, retry guard, world-alive bounded recovery & conflict recovery',
        brBoundsResizedOk && brBorderFalseShiftRejectedOk && healthPendingOk && waitRoundBlocksRetryOk && worldAliveNotClosedOk && lossRecoveredTelemetryOk && worldAliveBoundedCloseOk && conflictTimeoutResetOk,
        JSON.stringify({ brBoundsResizedOk, brBorderFalseShiftRejectedOk, healthPendingOk, waitRoundBlocksRetryOk, worldAliveNotClosedOk, lossRecoveredTelemetryOk, worldAliveBoundedCloseOk, conflictTimeoutResetOk }));
}

/* CARRY (#137 gap 1, multibox README "Main connection lost, server change"): the real world-session.js
 * members in a vm with stubs: the decision LM._lmMbCarryFor, the connection-level flush with the units
 * kept (_lmFlushConnection 'keep': the main world goes, the units' cells, the map geometry, the camera and
 * the focus stay, the anchor is recorded) against the plain one, the re-anchoring _lmMbReattach with the
 * real Spect#_lmXf and coords.js transform, and P1's lost life beside the units (_lmMbMainLost) */
if (groups.on()) {
    interface CCell { id: number; spectator?: number; x: number; _cellsIdx?: number; _playerIdx?: number }
    interface CXf { mx: number; my: number; mkx: number; mky: number }
    interface CUnit { number: number; player: boolean; _lmRemoved?: boolean; mapOffsetFixed: boolean; mapOffsetX: number; mapOffsetY: number; fixX: number; fixY: number; fix3x: number; fix3y: number; _lmKX: number; _lmKY: number; cell: CCell; _lmXf(): CXf; _lmReproject(o: CXf): void; _lmReviveGaveUp?(): boolean }
    interface CLM {
        ws: string; serverType: string; _lmBorderCX: number; _lmBorderCY: number; _lmBorderKX: number; _lmBorderKY: number; mapMinX: number; mapOffsetFixed: boolean;
        indexedCells: Record<number, CCell>; cells: CCell[]; cellcolors: object; _lmMbCarry?: string; _lmMbAnchor?: { cx: number; cy: number; kx: number; ky: number } | null;
        _lmWorldResetLast?: { scope: string }; _lmMbCarryFor(next?: string, type?: string): string; _lmFlushConnection(c: string): void; flushCellsData(): void; _lmMbReattach(): number; _lmMbMainLost(): boolean;
        _lmMbHandshakeChanged(): void; _lmMbRevived?: number;
    }
    const cb = testHelpers.codeBlock;
    const need = (h: string, src: string): string => { const b = cb(src, h); if (!b) throw new Error('CARRY: ' + h.trim() + ' not found'); return b; };
    const members = ['        flushCellsData(preserveMapGeometry, resync) {', '        _lmFlushConnection(carry) {', '        _lmMbCarryFor(next, nextType) {', '        _lmMbMainLost() {',
        '        _lmMbReattach() {', '        _lmMbHandshakeChanged() {', '        _lmWorldReset(scope, why) {'].map((h) => need(h, v4));
    const coords = ['function lmRawToWorld(', 'function lmWorldToRaw(', 'function lmMainCentre(', 'function lmMainScale(', 'function lmDisplayFlip(', 'function lmXfFwd(', 'function lmXfInv('].map((h) => need(h, sp));
    const HOST = hostHelpers.hostHelpers();
    const ctx: Record<string, unknown> = { console: { log() { }, warn() { }, error() { } }, _lmAddrParts: HOST._lmAddrParts };
    ctx['window'] = ctx;
    vm.createContext(ctx);
    vm.runInContext([testHelpers.coordSpacesSource(), coords.join('\n'), need('    function lmIdxFilter(', v4), need('    function lmIdxClear(', v4),
        'var calls = window.calls = [], drawRender = window.drawRender = { camX: 5, camY: 6 }, spects = window.spects = [], units = window.units = [];',
        'var lmMbPlayers = window.lmMbPlayers = { selectPlayer: function (t, w) { calls.push("select:" + t + ":" + w); window.multiboxPlayerEnabled = t || null; return true; } };',
        /* P1's life input (_lmMbMainLost) and the unit in focus (alive: lmMbAlive) */
        'var application = window.application = { _lmLifeInputEnd: function (l) { calls.push("lifeEnd:" + l); } };',
        'function getActiveSpect(n) { return n ? window.activeSpect || null : null; } function lmMbAlive(s) { return !!s && !!s.alive; }',
        'function lmSetMbUnit(n) { calls.push("set:" + n); } function lmTimeAlive() { } function lmObsResetAll() { calls.push("obsReset"); } function lmFoodRebuild() { }',
        'function _isExpandingLandClient() { return false; } function lmMbUnits() { return units.slice(); }',
        'function lmMbFallbackUnit(p, why) { calls.push("fallback:" + why); return window.fallbackTo; } function lmMbDeathMenuDue() { return !window.anyAlive; }',
        'var Spect = window.Spect = { _lmNoUnitServer: function () { return window.noUnit || ""; } };',
        'window._lmIsRoomUrl = function (u) { return String(u).indexOf("/el-room/") >= 0; };',
        'var LM = window.legendmod = window.ogario = { flushSpecsData: function (c) { calls.push("specs:" + (c || "")); } }, ogario = LM;',
        'var _lmM = {' + members.join(',\n') + '};',
        'Object.defineProperties(LM, Object.getOwnPropertyDescriptors(_lmM));',
        'var _lmXfHost = {' + need('        _lmXf() {', sp) + '};',
        'window.xfOf = function (u) { return _lmXfHost._lmXf.call(u); };'].join('\n'), ctx, { filename: 'mbswap-carry.js' });
    const LM = ctx['legendmod'] as CLM, calls = ctx['calls'] as string[], units = ctx['units'] as CUnit[], xfOf = ctx['xfOf'] as (u: CUnit) => CXf;
    const fwd = ctx['lmXfFwd'] as (v: number, axis: number, T: CXf) => number, inv = ctx['lmXfInv'] as (v: number, axis: number, T: CXf) => number;
    Object.assign(LM, { ws: 'wss://arena-1.agar.io:443', serverType: 'agario', isLegendWorld: false, connectionIntegrity: true, play: false, _connectSeq: 3,
        mapOffsetFixed: true, mapMinX: -7000, mapMinY: -7100, mapMaxX: 7100, mapMaxY: 7000, mapOffsetX: -50, mapOffsetY: 50, _lmBorderCX: 50, _lmBorderCY: -50, _lmBorderKX: 0.99, _lmBorderKY: 1.01 });
    const mkUnit = (n: number, fixed: boolean, removed?: boolean): CUnit => {
        const u: CUnit = { number: n, player: true, _lmRemoved: !!removed, mapOffsetFixed: fixed, mapOffsetX: -300, mapOffsetY: 200, fixX: -1, fixY: 1, fix3x: 2, fix3y: -1, _lmKX: 1.01, _lmKY: 0.98,
            cell: { id: 2 + n, spectator: n, x: 0 }, _lmXf() { return xfOf(this); },
            _lmReproject(o: CXf) { const t = this._lmXf(); this.cell.x = fwd(inv(this.cell.x, 0, o), 0, t); } };
        return u;
    };
    /* the decision */
    const d: string[] = [];
    d.push(LM._lmMbCarryFor()); /* no unit */
    units.push(mkUnit(7, true, true)); d.push(LM._lmMbCarryFor()); /* only a removed one */
    const u2 = mkUnit(2, true), u3 = mkUnit(3, false), u4 = mkUnit(4, true, true);
    units.length = 0; units.push(u2, u3, u4);
    d.push(LM._lmMbCarryFor(), LM._lmMbCarryFor('wss://arena-1.agar.io:443', 'agario'), LM._lmMbCarryFor('wss://arena-2.agar.io:443', 'agario'),
        LM._lmMbCarryFor('wss://eu.expanding.land:443', 'expandingland'), LM._lmMbCarryFor('wss://x.sigmally.com', 'sigmally'));
    LM.serverType = 'expandingland';
    d.push(LM._lmMbCarryFor('wss://eu.expanding.land/el-room/abc', 'expandingland'));
    LM.serverType = 'imsolo';
    d.push(LM._lmMbCarryFor('wss://imsolo.pro.replay', 'imsolo'));
    LM.serverType = 'agario';
    ctx['noUnit'] = 'room'; d.push(LM._lmMbCarryFor()); ctx['noUnit'] = '';
    ctx['_lmReplayQuiet'] = 1; d.push(LM._lmMbCarryFor()); ctx['_lmReplayQuiet'] = 0;
    check('CARRY (#137 gap 1) the decision: no unit / only a removed one: end; lost: keep; the same URL: keep; another arena: move; another game, Sigmally, a private room, a replay, a server without units, a replay rebuilt: end',
        d.join() === ',,keep,keep,move,,,,,,', d.join());
    /* a version change (master._lmVersionReconnect -> _lmMbHandshakeChanged): the next connect to the same URL moves
     * the units (they reopen with the new handshake), once; a lost socket does not use it up; no URL is no lost socket */
    LM._lmMbHandshakeChanged();
    const hs = [LM._lmMbCarryFor(), LM._lmMbCarryFor('wss://arena-1.agar.io:443', 'agario'), LM._lmMbCarryFor('wss://arena-1.agar.io:443', 'agario'), LM._lmMbCarryFor('', 'agario')];
    check('CARRY a version change: the same URL moves the units once (keep after), a lost socket keeps them and does not use it up, an empty URL ends',
        hs.join() === 'keep,move,keep,', hs.join());
    /* the flush with the units kept */
    const main: CCell = { id: 1, x: 0 }, uc: CCell = u2.cell, colours = { a: 1 };
    Object.assign(LM, { indexedCells: { 1: main, [uc.id]: uc }, cells: [main, uc], playerCells: [main], playerCellsMulti: [uc], food: [], viruses: [], removedCells: [], cellcolors: colours });
    uc.x = fwd(1234, 0, xfOf(u2)); /* placed against the old main border */
    calls.length = 0;
    LM._lmFlushConnection('keep');
    const kept = !LM.indexedCells[1] && LM.indexedCells[uc.id] === uc && LM.cells.length === 1 && LM.cells[0] === uc && LM.mapMinX === -7000 && LM.mapOffsetFixed === true &&
        (ctx['drawRender'] as { camX: number }).camX === 5 && calls.join() === 'specs:keep' && LM._lmMbCarry === '' && !!LM._lmWorldResetLast && LM._lmWorldResetLast.scope === 'main-lost' &&
        LM.cellcolors === colours && !!LM._lmMbAnchor && LM._lmMbAnchor.cx === 50 && LM._lmMbAnchor.cy === -50 && LM._lmMbAnchor.kx === 0.99 && LM._lmMbAnchor.ky === 1.01;
    check('CARRY flush with the units kept: the main cell goes, the unit\'s stays, the map geometry, mapOffsetFixed, the camera and the colours stay, no session selection, the anchor recorded (main-lost)',
        kept, calls.join() + ' ' + JSON.stringify({ anchor: LM._lmMbAnchor, last: LM._lmWorldResetLast, minX: LM.mapMinX, n: LM.cells.length }));
    /* the next connection's border: the kept unit with a fixed frame is reprojected from the anchor */
    Object.assign(LM, { _lmBorderCX: 80, _lmBorderCY: 10, _lmBorderKX: 1.02, _lmBorderKY: 0.97 });
    const want = fwd(1234, 0, xfOf(u2)), x3 = u3.cell.x, x4 = u4.cell.x;
    const n1 = LM._lmMbReattach(), n2 = LM._lmMbReattach();
    check('CARRY re-anchoring at the new main border: the unit with a fixed frame lands where a packet under the new border puts it (the unfixed and the removed one untouched), once',
        n1 === 1 && n2 === 0 && Math.abs(u2.cell.x - want) < 1e-6 && u3.cell.x === x3 && u4.cell.x === x4 && LM._lmMbAnchor === null, n1 + '/' + n2 + ' ' + u2.cell.x + ' vs ' + want);
    /* the units that gave up while P1 was lost reconnect at that border, once (Spect#_lmReviveGaveUp); a removed one never */
    const rv = { u2: 0, u3: 0, u4: 0 };
    u2._lmReviveGaveUp = () => { rv.u2++; return false; };
    u3._lmReviveGaveUp = () => { rv.u3++; return true; };
    u4._lmReviveGaveUp = () => { rv.u4++; return true; };
    LM._lmMbAnchor = { cx: 80, cy: 10, kx: 1.02, ky: 0.97 };
    const ra1 = LM._lmMbReattach(), rev1 = LM._lmMbRevived, ra2 = LM._lmMbReattach();
    check('CARRY at the new main border a unit that had given up reconnects (one try per reconnect), the placed one is reprojected, the removed one untouched; no anchor: nothing',
        ra1 === 1 && rev1 === 1 && ra2 === 0 && rv.u2 === 1 && rv.u3 === 1 && rv.u4 === 0, JSON.stringify({ ra1, rev1, ra2, rv }));
    delete u2._lmReviveGaveUp; delete u3._lmReviveGaveUp; delete u4._lmReviveGaveUp;
    /* the plain connection-level flush (the session ends) */
    calls.length = 0;
    LM._lmMbAnchor = { cx: 1, cy: 1, kx: 1, ky: 1 };
    LM.flushCellsData();
    check('CARRY the plain connection-level flush: P1 selected (session), every world cell and the map geometry go, the camera resets, the anchor goes, flushSpecsData without a carry',
        calls.join() === 'select:null:session,obsReset,specs:' && LM.mapMinX === 0 && !LM.indexedCells[uc.id] && (ctx['drawRender'] as { camX: number }).camX === 0 && LM._lmMbAnchor === null,
        calls.join() + ' minX ' + LM.mapMinX);
    /* P1's lost life */
    calls.length = 0; ctx['multiboxPlayerEnabled'] = 0; ctx['fallbackTo'] = 5; ctx['anyAlive'] = true;
    const lost1 = LM._lmMbMainLost(), c1 = calls.join();
    calls.length = 0; ctx['multiboxPlayerEnabled'] = 3; ctx['activeSpect'] = { alive: true };
    const lost2 = LM._lmMbMainLost(), c2 = calls.join();
    ctx['anyAlive'] = false;
    const lost3 = LM._lmMbMainLost();
    check('CARRY P1 lost beside a living unit: the focus on P1 goes to it (disconnect), a unit in focus keeps it, no menu while one lives',
        lost1 === true && c1 === 'fallback:disconnect,select:5:disconnect' && lost2 === true && c2 === '' && lost3 === false, [lost1, c1, lost2, c2, lost3].join(' | '));
    /* P1's life input (Pause, permanent feed, aim lock) ends with its lost life unless the focus moved (the focus
     * change ended it) or you steer a living unit */
    calls.length = 0; ctx['multiboxPlayerEnabled'] = 0; ctx['fallbackTo'] = 0; ctx['anyAlive'] = true;
    LM._lmMbMainLost(); const c4 = calls.join();
    calls.length = 0; ctx['multiboxPlayerEnabled'] = 3; ctx['activeSpect'] = { alive: false };
    LM._lmMbMainLost(); const c5 = calls.join();
    ctx['activeSpect'] = null; ctx['multiboxPlayerEnabled'] = 0;
    check('CARRY P1 lost with the focus on it and no unit to take it, or on a dead unit: its life input ends (lost); moved or steering a living unit: not here',
        c4 === 'fallback:disconnect,lifeEnd:true' && c5 === 'lifeEnd:true' && c1.indexOf('lifeEnd') < 0 && c2 === '', c4 + ' | ' + c5);
    /* the real Spect#_lmServerMove (unit-socket.js): an open unit's socket is dropped as a lost one (its handlers
     * detached, closed, its own onclose with that socket and generation, a new reconnect budget); a unit without a
     * socket (given up) gets a 1 s reconnect that opens the new server; a spectator, a removed or a closed unit: nothing */
    interface MSock { onopen: unknown; onmessage: unknown; onerror: unknown; onclose: unknown; closed: number; close(): void }
    interface MUnit { player: boolean; closedByUser: boolean; _lmRemoved: boolean; socket: MSock | null; connectionGeneration: number; _reconnectAttempts: number; _openedAt: number; reconnectTimer: unknown; log: string[]; _lmServerMove(): boolean; _lmReviveGaveUp(): boolean }
    const mt: Array<{ fn: () => void; ms: number }> = [];
    /* with the shared 1 s reconnect (_lmReconnectSoon) and the revive at P1's same-server reconnect (_lmReviveGaveUp) */
    /* (an older build: without the delay, so the NET checks below report what is missing) */
    const soonHead = cb(sp, '        _lmReconnectSoon(delayMs) {') ? '        _lmReconnectSoon(delayMs) {' : '        _lmReconnectSoon() {';
    const moveSrc = ['        _lmServerMove() {', '        _lmReviveGaveUp() {', soonHead].map((h) => need(h, sp)).join(',\n');
    const mkMove = (o: Partial<MUnit>): MUnit => Object.assign((new Function('setTimeout', 'clearTimeout', 'return ({' + moveSrc + '});') as
        (st: (fn: () => void, ms: number) => number, ct: () => void) => object)((fn, ms) => { mt.push({ fn, ms }); return mt.length; }, () => { }), {
        player: true, closedByUser: false, _lmRemoved: false, socket: null, connectionGeneration: 4, _reconnectAttempts: 6, _openedAt: 9, reconnectTimer: null, log: [] as string[],
        onclose(this: MUnit, so: MSock, g: number) { this.log.push('onclose:' + (so === this.socket) + ':' + g); this.socket = null; },
        connect(this: MUnit) { this.log.push('connect'); }, _lmUnitSync(this: MUnit, w: string) { this.log.push('sync:' + w); }
    }, o) as MUnit;
    const sock: MSock = { onopen: 1, onmessage: 1, onerror: 1, onclose: 1, closed: 0, close() { this.closed++; } };
    const open = mkMove({ socket: sock }), r1 = open._lmServerMove();
    const openOk = r1 && sock.closed === 1 && sock.onopen === null && sock.onmessage === null && sock.onerror === null && sock.onclose === null &&
        open.log.join() === 'onclose:true:4' && open._reconnectAttempts === 0 && open._openedAt === 0 && !mt.length;
    const gaveUp = mkMove({}), r2 = gaveUp._lmServerMove();
    const armed = mt.length === 1 && mt[0].ms === 1000 && gaveUp.log.join() === 'sync:socket close';
    if (mt[0]) mt[0].fn();
    const gaveUpOk = r2 && armed && gaveUp.log.join() === 'sync:socket close,connect' && gaveUp.reconnectTimer === null;
    const none = [mkMove({ player: false, socket: sock }), mkMove({ _lmRemoved: true }), mkMove({ closedByUser: true })].map((u) => u._lmServerMove());
    check('CARRY Spect#_lmServerMove: an open unit drops its socket as a lost one (detached, closed, its onclose, a new budget); one that gave up reconnects in 1 s; a spectator, removed or closed unit: nothing',
        openOk && gaveUpOk && none.every((x) => x === false) && sock.closed === 1, JSON.stringify({ openOk, gaveUpOk, none, open: open.log, gaveUp: gaveUp.log }));
    /* Spect#_lmReviveGaveUp (P1 back on the same server): only a unit that gave up (no socket, no retry timer)
     * reconnects, in 1 s with a new budget, once (its armed timer makes a second call a no-op) */
    mt.length = 0;
    const failedU = mkMove({}), v1 = failedU._lmReviveGaveUp(), v1b = failedU._lmReviveGaveUp();
    const reviveArmed = v1 && !v1b && mt.length === 1 && mt[0].ms === 1000 && failedU._reconnectAttempts === 0 && failedU._openedAt === 0 && failedU.log.join() === 'sync:socket close';
    if (mt[0]) mt[0].fn();
    const reviveOk = reviveArmed && failedU.log.join() === 'sync:socket close,connect';
    const sock2: MSock = { onopen: 1, onmessage: 1, onerror: 1, onclose: 1, closed: 0, close() { this.closed++; } };
    const noRevive = [mkMove({ socket: sock2 }), mkMove({ reconnectTimer: 7 }), mkMove({ player: false }), mkMove({ _lmRemoved: true }), mkMove({ closedByUser: true })].map((u) => u._lmReviveGaveUp());
    check('CARRY Spect#_lmReviveGaveUp: a unit that gave up reconnects in 1 s with a new budget, once; open, retrying, spectator, removed or closed: nothing (its socket untouched)',
        reviveOk && noRevive.every((x) => x === false) && sock2.closed === 0 && mt.length === 1, JSON.stringify({ reviveOk, noRevive, log: failedU.log, timers: mt.length }));

    /* NET (network away and back, a Wi-Fi drop or a phone between networks): the real Spect#onclose,
     * _lmReconnectSoon, _lmPassiveRetryAllowed, _lmRetryPassiveConnect and the statics Spect._lmOffline /
     * _lmNetworkBack on stand-in units and Full Map tiles. While navigator.onLine is false a close is not
     * counted (a unit gave up after 8, a tile went failed with a 3-minute retry): one quiet retry per
     * LM_NET_OFFLINE_RETRY_MS. 'online' reconnects each waiting or given-up unit (1 s) and tile (spaced by
     * LM_TILE_RENEW_GAP_MS) through its own reconnect and generation; an open socket, a unit removed and a
     * tile closed (Full Map off) are left alone; a second 'online' connects nothing more. */
    {
        interface NSock { closed: number; close(): void }
        interface NUnit {
            number: number; player: boolean; tile: number | null; closedByUser: boolean; _lmRemoved: boolean; socket: NSock | null; connectionGeneration: number;
            _reconnectAttempts: number; _openedAt: number; reconnectTimer: number | null; active: boolean; log: string[]; connects: number; _lmFollow?: unknown;
            onclose(so: NSock | null, g: number): void; _lmReconnectSoon(ms?: number): void;
        }
        interface NTimer { id: number; fn: () => void; at: number; ms: number }
        let now = 0, tid = 0;
        const timers: NTimer[] = [];
        const st = (fn: () => void, ms: number): number => { const id = ++tid; timers.push({ id, fn, at: now + ms, ms }); return id; };
        const ct = (id: number | null): void => { const i = timers.findIndex((x) => x.id === id); if (i >= 0) timers.splice(i, 1); };
        const run = (to: number): void => { for (;;) { timers.sort((a, b) => a.at - b.at); if (!timers.length || timers[0].at > to) break; const x = timers.shift()!; now = x.at; x.fn(); } now = to; };
        const nav = { onLine: true };
        const nwin: { spects: NUnit[]; lmSpecMode: string; legendmod: object; multiboxPlayerEnabled: number; MultiPending: unknown } = { spects: [], lmSpecMode: 'full', legendmod: {}, multiboxPlayerEnabled: 0, MultiPending: null };
        const S: Record<string, unknown> = { LM_TILE_RENEW_GAP_MS: 1000, LM_NET_OFFLINE_RETRY_MS: 15000 };
        const statics = ['    static _lmOffline() {', '    static _lmNetworkBack() {'].map((h) => cb(sp, h));
        if (statics.every((b) => b)) Object.assign(S, (new Function('navigator', 'window', 'Spect', 'return ({' + statics.map((b) => b!.replace(/^\s*static /, '')).join(',\n') + '});') as
            (n: unknown, w: unknown, s: unknown) => object)(nav, nwin, S));
        const protoSrc = ['        onclose(socket, generation) {', soonHead, '        _lmPassiveRetryAllowed(generation) {', '        _lmRetryPassiveConnect(label, scheduleSlowOnThrow) {']
            .map((h) => need(h, sp)).join(',\n');
        const proto = (new Function('setTimeout', 'clearTimeout', 'performance', 'window', 'legendmod', 'Spect', 'lmMbPlayerEvent', 'lmMbFallbackUnit', 'console', 'return ({' + protoSrc + '});') as
            (...a: unknown[]) => object)(st, ct, { now: () => now }, nwin, nwin.legendmod, S, () => { }, () => 0, { log() { }, warn() { }, error() { } });
        const mkSock = (): NSock => ({ closed: 0, close() { this.closed++; } });
        const mkN = (o: Partial<NUnit>): NUnit => {
            const u = Object.assign(Object.create(proto) as object, {
                number: 0, player: true, tile: null, closedByUser: false, _lmRemoved: false, socket: mkSock(), connectionGeneration: 1, _reconnectAttempts: 0, _openedAt: 0,
                reconnectTimer: null, active: false, log: [] as string[], connects: 0,
                connect(this: NUnit) { this.connects++; this.connectionGeneration++; this.closedByUser = false; this.reconnectTimer = null; this.socket = mkSock(); },
                _lmUnitSync() { }, _lmTileSync() { }, _lmTileTo(this: NUnit, s: string) { this.log.push(s); }, flushCellsData() { }, _lmDropLooks() { }, resetConnectionState(this: NUnit) { ct(this.reconnectTimer); this.reconnectTimer = null; },
                _lmLoginEnd() { }, terminate() { }, _lmFocusTo() { }, closeConnection(this: NUnit) { this.closedByUser = true; }
            }, o) as NUnit;
            nwin.spects.push(u);
            return u;
        };
        const drop = (u: NUnit): void => { u.onclose(u.socket, u.connectionGeneration); };
        const healthy = mkN({ number: 2 }), healthySock = healthy.socket;
        const unit = mkN({ number: 3 }), removed = mkN({ number: 4, _lmRemoved: true, socket: null });
        const tiles = [10, 11, 12, 13].map((n, i) => mkN({ number: n, player: false, tile: i }));
        const offTile = mkN({ number: 14, player: false, tile: 4, closedByUser: true, socket: null });
        const lost = [unit].concat(tiles);
        /* 12 drops while offline: each retry is the quiet one, nothing counted, nothing gives up */
        nav.onLine = false;
        const delays: number[] = [];
        for (let r = 0; r < 12; r++) {
            lost.forEach((u) => { drop(u); const t = timers.find((x) => x.id === u.reconnectTimer); delays.push(t ? t.ms : -1); });
            run(now + 15000);
        }
        const notCounted = lost.every((u) => u._reconnectAttempts === 0 && u.log.indexOf('failed') < 0 && u.connects === 12) && delays.every((d) => d === 15000);
        check('NET: 12 drops of a unit and 4 Full Map tiles while offline count nothing: no give-up, no failed tile, one quiet retry each per 15 s',
            notCounted, JSON.stringify({ attempts: lost.map((u) => u._reconnectAttempts), connects: lost.map((u) => u.connects), failed: lost.map((u) => u.log.indexOf('failed') >= 0), delays: delays.slice(0, 10) }));
        /* the last drop waits on its quiet retry; then a unit that had given up before the outage (no socket, no timer) */
        lost.forEach((u) => drop(u));
        const gaveUp = mkN({ number: 5, socket: null, _reconnectAttempts: 9 });
        const c0 = nwin.spects.map((u) => u.connects);
        nav.onLine = true;
        const back = typeof S['_lmNetworkBack'] === 'function' ? (S['_lmNetworkBack'] as () => number)() : -1;
        const again = typeof S['_lmNetworkBack'] === 'function' ? (S['_lmNetworkBack'] as () => number)() : -1;
        const armed = nwin.spects.map((u) => { const t = timers.find((x) => x.id === u.reconnectTimer); return t ? t.at - now : -1; });
        /* units in 1 s, tiles at 2, 3, 4, 5 s (one per LM_TILE_RENEW_GAP_MS); healthy, removed and closed: none */
        const plan = [-1, 1000, -1, 2000, 3000, 4000, 5000, -1, 1000].join();
        const perSecond: number[] = [];
        for (let s = 1; s <= 6; s++) { const before = nwin.spects.reduce((n, u) => n + u.connects, 0); run(now + 1000); perSecond.push(nwin.spects.reduce((n, u) => n + u.connects, 0) - before); }
        run(now + 60000);
        const added = nwin.spects.map((u, i) => u.connects - c0[i]);
        check("NET: 'online' reconnects the waiting unit, the one that gave up and each waiting tile once, with a new budget (units in 1 s, tiles 1 s apart); an open socket, a removed unit and a tile of Full Map off are untouched; a second 'online' connects nothing more",
            back === 6 && again === 6 && armed.join() === plan && perSecond.join() === '2,1,1,1,1,0' && added.join() === '0,1,0,1,1,1,1,0,1' &&
            healthy.socket === healthySock && healthySock!.closed === 0 && gaveUp._reconnectAttempts === 0 && offTile.closedByUser && removed.socket === null,
            JSON.stringify({ back, again, armed, perSecond, added }));
        /* #253 ROOT-A03 (timer identity): a retired retry callback (its timer replaced: onclose's retry by a
         * _lmReconnectSoon, one _lmReconnectSoon by the next) that still runs neither nulls the newer timer's
         * slot nor connects; the newer timer connects once */
        nav.onLine = true;
        const fnOf = (u: NUnit): (() => void) | null => { const t = timers.find((x) => x.id === u.reconnectTimer); return t ? t.fn : null; };
        const tu = mkN({ number: 6 });
        drop(tu);
        const retired1 = fnOf(tu);
        tu._lmReconnectSoon(5000);
        const retired2 = fnOf(tu);
        tu._lmReconnectSoon(5000);
        const newer = tu.reconnectTimer;
        if (retired1) retired1();
        if (retired2) retired2();
        const keptSlot = tu.reconnectTimer === newer && newer !== null && tu.connects === 0;
        run(now + 6000);
        check('#253 ROOT-A03: a retired unit retry callback leaves the newer retry timer\'s slot alone and connects nothing; the newer timer connects once',
            !!retired1 && !!retired2 && keptSlot && tu.connects === 1, JSON.stringify({ keptSlot, connects: tu.connects, slot: tu.reconnectTimer, newer }));
        /* DCE-25-A6-03: exercise the manual recovery entry point using the real
         * passive retry owner. Failure must replace, not remove, its slow timer. */
        {
            const tile = mkN({ number: 16, player: false, tile: 6, socket: null });
            const oldTimer = st(() => { throw new Error('retired retry'); }, 180000);
            tile.reconnectTimer = oldTimer;
            Object.assign(tile, {
                _lmTileState: 'failed',
                connect() { throw new Error('synthetic socket failure'); },
                _lmDropSocket() {
                    ct(tile.reconnectTimer);
                    tile.reconnectTimer = null;
                    tile.connectionGeneration++;
                    return null;
                }
            });
            const w = {
                lmSpecMode: 'full', spects: [tile, healthy],
                legendmod: {
                    _lmSpecLocal: () => false, isSocketOpen: () => true,
                    _lmConnIs: () => true, _lmFullMapModeOff: () => false, integrity: true,
                    _lmLbSeq: 1, _connectSeq: 1, _lmFullMapCrowd: false,
                    mapOffsetFixed: true, _lmFullMapMissing: () => false
                }
            };
            const fc = vm.createContext({ window: w });
            vm.runInContext(read('LMexpress/engine/spect/fullmap-health.js'), fc);
            const restarted = (w as unknown as { lmFullMapRetry(): number }).lmFullMapRetry();
            const t = timers.find((x) => x.id === tile.reconnectTimer);
            check('DCE-25-A6-03: failed manual Full Map retry retains one slow retry, leaves healthy player alone',
                restarted === 0 && !!t && t.ms === 180000 && t.id !== oldTimer &&
                !timers.some((x) => x.id === oldTimer) && tile.log.join() === 'failed' && healthy.socket === healthySock,
                JSON.stringify({ restarted, timer: tile.reconnectTimer, log: tile.log }));
            ct(tile.reconnectTimer);
            tile.reconnectTimer = null;
        }
        /* #266 FX-MB-23: a tile's retry whose connect throws drops the socket and state (Spect#_lmDropSocket) and
         * stays retryable: never closed for good (closeConnection set closedByUser, then the retry set it back),
         * its state failed and its slow retry armed. Fails on the old code (closedByUser true, then false). */
        {
            const tt = mkN({ number: 15, player: false, tile: 5 });
            const writes: boolean[] = [];
            let cbu = false, drops = 0;
            Object.defineProperty(tt, 'closedByUser', { get() { return cbu; }, set(v: boolean) { writes.push(v); cbu = v; }, configurable: true });
            Object.assign(tt, { connect() { throw new Error('socket'); }, _lmDropSocket() { drops++; return null; } });
            const ok = (tt as unknown as { _lmRetryPassiveConnect(l: string, s: boolean): boolean })._lmRetryPassiveConnect('retry', true);
            check('#266 FX-MB-23: a tile retry whose connect throws drops its socket and state once and is never closed for good (closedByUser untouched); failed, its slow retry armed',
                ok === false && drops === 1 && writes.length === 0 && !cbu && tt.log.join() === 'failed' && tt.reconnectTimer !== null,
                JSON.stringify({ ok, drops, writes, log: tt.log, timer: tt.reconnectTimer }));
        }
    }
}

groups.at('economy');
// #141 item 14: a unit's own account economy, read only from its socket's 102 answers (world/economy-handlers.js)
if (groups.on()) {
    const readFn = testHelpers.needBlock(v4, 'lmEconomyRead(snap', 'ogario.v4.js');
    const sumFn = testHelpers.needBlock(v4, 'lmEconomySummary(snap', 'ogario.v4.js');
    const ectx = vm.createContext({
        window: { formatAgarProduct: (p: string, n: number) => p + ':' + n, formatAgarDurationSeconds: (s: number) => (s / 60) + 'm' },
        Object, Array, Math, Number, String
    });
    type Eco = { coins: number | null; dna: number | null; boosts: Record<string, number>; active: unknown[]; quests: unknown[] } | null;
    const eco = vm.runInContext('({' + readFn + ',\n' + sumFn + ',\nlmQuestDescribe: function (t, g) { return { description: t + " " + g }; } })', ectx) as {
        lmEconomyRead(s: Eco, m: unknown, gen: number, now: number): Eco; lmEconomySummary(s: Eco, now: number): string;
    };
    const now = 1000000;
    const coinUpd = (n: number) => ({ type: 75, walletUpdatesField: { productUpdates: [{ userWalletItem: { type: 1, productId: 'coin', amount: n } }] } });
    const guest = eco.lmEconomyRead(null, coinUpd(9), 3, now);
    let s = eco.lmEconomyRead(null, { type: 11, loginResponseField: {
        userWallet: [{ type: 1, productId: 'coin', amount: 120 }, { type: 1, productId: 'dna', amount: 5 }, { type: 2, productId: 'mass_2x_1h', amount: 3 }, { type: 3, productId: 'skin_x', amount: 1 }],
        userBoosts: [{ productId: 'xp_2x_1h', expiresInSeconds: 600 }],
        userActiveQuests: [{ type: 'eat_food', goal: 50, expiresInSeconds: 3600 }]
    } }, 3, now);
    s = eco.lmEconomyRead(s, coinUpd(150), 3, now);
    const otherSocket = eco.lmEconomyRead(s, coinUpd(1), 4, now);
    s = eco.lmEconomyRead(s, { type: 113, activateBoostResponseField: { userBoostItem: { productId: 'mass_2x_1h', expiresInSeconds: 3600 }, productUpdates: [{ userWalletItem: { type: 2, productId: 'mass_2x_1h', amount: 2 } }] } }, 3, now);
    const line = eco.lmEconomySummary(s, now);
    const want = ['coin:150', 'dna:5', 'xp_2x_1h:1 — 10m', 'mass_2x_1h:1 — 60m', 'eat_food 50 — 60m', 'mass_2x_1h:2'];
    check('#141: a unit\'s coins, DNA, boosts and quests from its own login and later answers; none for a guest, another socket\'s answers change nothing',
        guest === null && otherSocket === s && !!s && s.coins === 150 && line === want.join(' · ') && eco.lmEconomySummary(null, now) === '',
        JSON.stringify({ guest, s, line }));
}

// #236 items 1, 2 and 5: each logged-in Multibox account's own free coins, brewing, potion opening and roster
// actions (world/economy-handlers.js, economy/potions.js, app/app-multibox-roster.js) with offline fixtures:
// a fake application records every request with the account it was sent for; nothing reaches a server.
if (groups.on()) {
    const ehAst = sourceAst.symbols(fs.readFileSync('LMexpress/engine/core/world/economy-handlers.js', 'utf8'), 'economy-handlers.js');
    const ptAst = sourceAst.symbols(fs.readFileSync('LMexpress/engine/core/economy/potions.js', 'utf8'), 'potions.js');
    const rsAst = sourceAst.symbols(fs.readFileSync('LMexpress/engine/core/app/app-multibox-roster.js', 'utf8'), 'app-multibox-roster.js');
    type Res = { ok: boolean; code: number } | undefined;
    type Pot = { slot: number; status: number; productId: string; readyAt: number };
    type Eco = { gen: number; coins: number | null; boosts: Record<string, number>; events: Record<string, number>; pending: Record<string, unknown>;
        results: Record<string, Res>; potions: Record<number, Pot> | null; skipEventDue?: boolean };
    type U = { slotId: number; slotEpoch: number; connectionGeneration: number; ready: boolean; _lmEconomy: Eco | null; _lmAccountReady(): boolean };
    const sent: string[] = [];
    let sendOk = true;
    const rec = (what: string, u: U) => { sent.push('P' + u.slotId + ':' + what); return sendOk; };
    const app = {
        activateTimedEvent: (id: string, u: U) => rec('110 ' + id, u), activateQuest: (p: string, u: U) => rec('114 ' + p, u),
        activateBoost: (p: string, u: U) => rec('112 ' + p, u), softPurchase: (p: string, u: U) => rec('70 ' + p, u),
        brewPotion: (s: number, u: U) => rec('122 ' + s, u), openPotion: (s: number, user: boolean, u: U) => rec('124 ' + s + (user ? ' user' : ''), u)
    };
    const settings = { autobrewing: false, autoOpenFullPotions: false, autoSkipBrewTokens: false };
    const boostInfo: Record<string, { productId: string; purchaseId: string; price: number | null; currency: string }> = {
        mass_2x_1h: { productId: 'mass_2x_1h', purchaseId: 'buy_mass_2x_1h', price: 50, currency: 'coin' },
        xp_2x_1h: { productId: 'xp_2x_1h', purchaseId: 'buy_xp_2x_1h', price: 900, currency: 'coin' },
        mass_3x_1h: { productId: 'mass_3x_1h', purchaseId: 'buy_mass_3x_1h', price: null, currency: 'coin' }
    };
    const units: U[] = [];
    /* the delays of the account timers armed (lmUnitEcoSchedule); none fires here */
    const ecoTimers: number[] = [];
    /* the roster reads Date.now(): the same virtual clock as the economy calls (now, below) */
    class EcoDate extends Date { static override now(): number { return now; } }
    /* #236 review ECO-R05: the saved accounts of this device a unit signed in with (lmMbAccList, mb-login.js) and their shown names */
    const accKnown: Record<number, string> = { 2: 'Anna', 3: 'Bob', 6: 'Cleo' };
    const ectx = vm.createContext({
        Object, Array, Math, Number, String, JSON, Date: EcoDate, defaultmapsettings: settings,
        lmMbAccList: () => units.filter((u) => !!accKnown[u.slotId]).map((u) => ({ id: 'acc-' + accKnown[u.slotId], provider: 'google', unit: u })),
        lmMbUnits: () => units, setTimeout: (_f: unknown, ms: number) => { ecoTimers.push(ms); return ecoTimers.length; }, clearTimeout: () => { },
        lmMbPlayers: { get: (slot: number) => units.find((u) => u.slotId === slot) || null },
        lmT: (k: string, a?: unknown[]) => k + (a ? '[' + a.join('|') + ']' : ''), _lmG1e: (s: string) => s,
        window: null as unknown
    }) as vm.Context & Record<string, unknown>;
    ectx['window'] = Object.assign(ectx, {
        application: app, formatAgarProduct: (p: string, n: number) => p + ':' + n, formatAgarDurationSeconds: (s: number) => (s / 60) + 'm',
        formatAgarCurrency: (n: number, c: string) => n + ' ' + c, getAgarBoostInfo: (p: string) => boostInfo[p] || null,
        getAgarBoostCatalog: () => Object.keys(boostInfo).map((k) => boostInfo[k]),
        lmMbPaccName: (a: { unit: U }) => accKnown[a.unit.slotId] || '',
        _lmSkipBrewTokenForSlot: (slot: number, own: Record<string, number>) => { for (const k in own) if (own[k]! > 0 && parseInt(k.split('_slot_')[1]!, 10) === slot) return k; return ''; }
    });
    /* the #236 review's owners (ECO-R01..R03); an older build without them fails the checks below */
    const optSym = (ast: { symbol(n: string): string }, n: string): string[] => { try { return [ast.symbol(n)]; } catch (eSym) { return []; } };
    const lm = vm.runInContext('({' + ['lmEconomyRead', 'lmEconomySummary', 'lmUnitEcoExpire', 'lmUnitEcoSend', 'lmUnitEcoStep', 'lmUnitEcoOffer'].map((n) => ehAst.symbol(n))
        .concat(optSym(ehAst, 'lmUnitEcoBlock'), optSym(ehAst, 'lmUnitEcoSchedule')).join(',\n') + ',\n' +
        ptAst.symbol('lmPotionBrewPick') + ',\n' + ptAst.symbol('lmPotionAutoPick') + ',\nlmQuestDescribe: function (t, g) { return { description: t + " " + g }; } })', ectx) as {
        lmEconomyRead(s: Eco | null, m: unknown, gen: number, now: number): Eco | null; lmUnitEcoStep(u: U, now: number): number };
    ectx['legendmod'] = lm;
    const mk = (slot: number, gen: number): U => {
        const u: U = { slotId: slot, slotEpoch: 1, connectionGeneration: gen, ready: true, _lmEconomy: null,
            _lmAccountReady() { return this.ready && !!this._lmEconomy && this._lmEconomy['gen'] === this.connectionGeneration; } };
        units.push(u);
        return u;
    };
    let now = 5000000;
    const login = (u: U, extra: Record<string, unknown>) => {
        u._lmEconomy = lm.lmEconomyRead(null, { type: 11, loginResponseField: Object.assign({ userWallet: [{ type: 1, productId: 'coin', amount: 120 }, { type: 1, productId: 'dna', amount: 4 }] }, extra) }, u.connectionGeneration, now);
    };
    const feed = (u: U, msg: unknown, gen?: number) => { u._lmEconomy = lm.lmEconomyRead(u._lmEconomy, msg, gen === undefined ? u.connectionGeneration : gen, now); };
    const step = () => { for (const u of units) lm.lmUnitEcoStep(u, now); };
    const p2 = mk(2, 7), p3 = mk(3, 8), p4 = mk(4, 9), p5 = mk(5, 10);
    const guestP4 = () => p4._lmEconomy === null;
    login(p2, {});
    login(p3, { userTimedEvents: [{ eventId: 'hourlyBonus', nextAvailableInSeconds: 1200 }] });
    login(p5, {});
    p5.ready = false; /* its socket not ready (closed, a stale generation, removed) */
    /* P4: a guest (no login answer, no economy) */
    step();
    const first = sent.join(); sent.length = 0;
    step();
    const dup = sent.join(); sent.length = 0;
    /* P3's own socket's answer (its coins, its next time in 60 min) is not P2's: P2 stays pending; P2's own answer (coins with it) confirms its claim */
    feed(p3, { type: 111, activateTimedEventResponseField: { userTimedEvent: { eventId: 'hourlyBonus', nextAvailableInSeconds: 3600 }, productUpdates: [{ userWalletItem: { type: 1, productId: 'coin', amount: 140 } }] } });
    const p2StillPending = !!p2._lmEconomy!['pending']['hourly'];
    feed(p2, { type: 111, activateTimedEventResponseField: { userTimedEvent: { eventId: 'hourlyBonus', nextAvailableInSeconds: 3600 }, productUpdates: [{ userWalletItem: { type: 1, productId: 'coin', amount: 145 } }] } });
    const p2Done = p2._lmEconomy!['results']['hourly'];
    const p3Coins = p3._lmEconomy!['coins'], p2Coins = p2._lmEconomy!['coins'];
    /* a late answer of P2's old socket (generation 6) changes nothing */
    const before = JSON.stringify(p2._lmEconomy);
    feed(p2, { type: 111, activateTimedEventResponseField: { userTimedEvent: { eventId: 'hourlyBonus', nextAvailableInSeconds: 0 }, productUpdates: [{ userWalletItem: { type: 1, productId: 'coin', amount: 999 } }] } }, 6);
    const staleIgnored = JSON.stringify(p2._lmEconomy) === before;
    check('#236 item 1: each logged-in account claims its own hourly coins on its own socket when its own timer says so (P2 now, P3 in 20 min); a guest and a not-ready account send nothing; one pending claim per account; another account\'s or an old socket\'s answer changes nothing',
        first === 'P2:110 hourlyBonus' && guestP4() && dup === '' && p2StillPending && !!p2Done && p2Done.ok === true && p2Coins === 145 && p3Coins === 140 && staleIgnored,
        JSON.stringify({ first, dup, p2StillPending, p2Done, p2Coins, p3Coins, staleIgnored }));

    /* refusal and timeout: P3's claim (its timer reached) is not answered in 30 s: no success, and (ECO-R01) not
     * asked again while it is out, 11 min later neither: its answers carry no request id, so a second claim would
     * take the first one's late answer. Its late answer settles it (P2 is due too: only P3's requests count here) */
    const p3Only = () => { const r = sent.filter((x) => x.indexOf('P3:') === 0).join(); sent.length = 0; return r; };
    now += 3600 * 1000;
    step();
    const p3Claim = p3Only();
    now += 31000;
    step();
    const p3Res = p3._lmEconomy!['results']['hourly'];
    const heldNothing = p3Only();
    now += 11 * 60000;
    step();
    const stillOut = p3Only();
    /* its late answer, a refusal (cooling down: no coins, only its next time), is no success either: "not available yet" */
    feed(p3, { type: 111, activateTimedEventResponseField: { userTimedEvent: { eventId: 'hourlyBonus', nextAvailableInSeconds: 600 } } });
    const refused = p3._lmEconomy!['results']['hourly'] as (Res & { late?: boolean });
    feed(p2, { type: 111, activateTimedEventResponseField: { userTimedEvent: { eventId: 'hourlyBonus', nextAvailableInSeconds: 3600 }, productUpdates: [{ userWalletItem: { type: 1, productId: 'coin', amount: 150 } }] } });
    check('#236 item 1 / ECO-R01: a claim with no answer in 30 s shows as not answered (never a success) and is not asked again while it is out (11 min later neither); its late refusal settles it, marked late, as "not available yet" with the server\'s next time',
        p3Claim === 'P3:110 hourlyBonus' && p3Res && p3Res.ok === false && p3Res.code === -1 && heldNothing === '' && stillOut === '' &&
        refused && refused.ok === false && refused.code === 3 && refused.late === true && p3._lmEconomy!['events']['hourlyBonus'] === now + 600000 &&
        !(p3._lmEconomy as unknown as { unanswered: Record<string, unknown> }).unanswered['hourly'],
        JSON.stringify({ p3Claim, p3Res, heldNothing, stillOut, refused }));

    /* brewing: with Auto-brew on, one brew per account while none of its slots brews; then the skip-brew timed event */
    const slotList = (list: unknown[]) => ({ type: 123, brewPotionForSlotResponseField: { result: 1, userPotions: list } });
    p2._lmEconomy!['potions'] = null; p3._lmEconomy!['potions'] = null;
    feed(p2, { type: 62, gameOverField: { potionInfo: { newUserPotion: { slot: 1, status: 1, productId: 'potion_common' } } } });
    p2._lmEconomy!['potions'] = { 1: { slot: 1, status: 1, productId: 'potion_common', readyAt: now } };
    p3._lmEconomy!['potions'] = { 1: { slot: 1, status: 1, productId: 'potion_common', readyAt: now }, 2: { slot: 2, status: 2, productId: 'potion_rare', readyAt: now + 600000 } };
    step();
    const brewOff = sent.join(); sent.length = 0;
    settings.autobrewing = true;
    step();
    const brewOn = sent.join(); sent.length = 0;
    step();
    const brewDup = sent.join(); sent.length = 0;
    feed(p2, slotList([{ slot: 1, status: 2, productId: 'potion_common', secondsRemaining: 3600 }]));
    step();
    const afterBrew = sent.join(); sent.length = 0;
    check('#236 item 1: Auto-brew (its setting) brews each account\'s obtained potion on its own socket, never while one of its slots brews (P3), once until answered; a confirmed brew is followed by the skip-brew timed event (official onStartBrewing)',
        brewOff === '' && brewOn === 'P2:122 1' && brewDup === '' && afterBrew === 'P2:110 potionSkipBrew' && p2._lmEconomy!['potions']![1]!.status === 2,
        JSON.stringify({ brewOff, brewOn, brewDup, afterBrew }));

    /* item 5: all three slots taken, one ready: opened only with its switch on; a brewing slot with a listed free
     * skip token: opened once per brew; no token: nothing; a refused open waits 2 min; never a purchase */
    settings.autobrewing = false;
    const fullSlots = () => ({ 1: { slot: 1, status: 3, productId: 'a', readyAt: now - 1 }, 2: { slot: 2, status: 2, productId: 'b', readyAt: now + 900000 }, 3: { slot: 3, status: 1, productId: 'c', readyAt: now } });
    p2._lmEconomy!['potions'] = fullSlots(); p3._lmEconomy!['potions'] = null;
    p2._lmEconomy!['skipEventDue'] = false;
    step();
    const openOff = sent.join(); sent.length = 0;
    settings.autoOpenFullPotions = true;
    step();
    const openOn = sent.join(); sent.length = 0;
    feed(p2, { type: 125, openPotionForSlotResponseField: { result: 2 } });
    const openRefused = p2._lmEconomy!['results']['open'];
    const keptSlots = Object.keys(p2._lmEconomy!['potions']!).length;
    step();
    const heldOpen = sent.join(); sent.length = 0;
    settings.autoOpenFullPotions = false; settings.autoSkipBrewTokens = true;
    p3._lmEconomy!['potions'] = { 1: { slot: 1, status: 2, productId: 'b', readyAt: now + 900000 } };
    step();
    const noToken = sent.join(); sent.length = 0;
    feed(p3, { type: 75, walletUpdatesField: { productUpdates: [{ userWalletItem: { type: 9, productId: 'skip_brew_slot_1', amount: 1 } }] } });
    step();
    const withToken = sent.join(); sent.length = 0;
    feed(p3, { type: 125, openPotionForSlotResponseField: { result: 1, userPotions: [] } });
    p3._lmEconomy!['potions'] = { 1: { slot: 1, status: 2, productId: 'b', readyAt: now + 900000 } };
    step();
    const sameBrew = sent.join(); sent.length = 0;
    settings.autoSkipBrewTokens = false;
    check('#236 item 5: a ready potion with all 3 slots taken is opened only with its switch on; a refused open keeps the slots and waits; a brewing slot is opened only with a free skip token the account\'s own wallet lists, once per brew; no purchase is ever sent',
        openOff === '' && openOn === 'P2:124 1' && openRefused && openRefused.ok === false && openRefused.code === 2 && keptSlots === 3 && heldOpen === '' &&
        noToken === '' && withToken === 'P3:124 1' && sameBrew === '' && !/:70 /.test([openOff, openOn, heldOpen, noToken, withToken, sameBrew].join()),
        JSON.stringify({ openOff, openOn, openRefused, keptSlots, heldOpen, noToken, withToken, sameBrew }));

    /* item 2: the roster's account actions (real _lmMbEcoAct / _lmMbEcoHtml / _lmMbEcoToggle): a purchase only after
     * a confirmation naming the account, the boost and its exact price; a changed price asks again; not enough
     * coins, an unknown price, a replaced account or a second click send nothing; an owned boost is used by the
     * account the panel is for, whoever is controlled */
    const ui = vm.runInContext('({' + ['_lmMbEcoToggle', '_lmMbEcoHtml', '_lmMbEcoAct'].map((n) => rsAst.symbol(n)).concat(optSym(rsAst, '_lmMbEcoWhy'), optSym(rsAst, '_lmMbEcoMine'), optSym(rsAst, '_lmMbEcoAccOf'), optSym(rsAst, '_lmMbEcoPrivacy')).join(',\n') + '})', ectx) as {
        _lmMbEcoToggle(slot: number): void; _lmMbEcoHtml(): string; _lmMbEcoAct(act: string, arg: string, slot: number): void;
        _lmMbEcoConfirm: { offer: { price: number } } | null; _lmMbEcoNote: { text: string }; _lmMbEcoSlot: number };
    p2._lmEconomy!['boosts']['mass_2x_1h'] = 2;
    ui._lmMbEcoToggle(3);
    ui._lmMbEcoAct('buy', 'xp_2x_1h', 3);
    const poor = ui._lmMbEcoConfirm === null && ui._lmMbEcoNote.text === 'game1.hud.ecoNoFunds';
    ui._lmMbEcoAct('buy', 'mass_3x_1h', 3);
    const unknownPrice = ui._lmMbEcoConfirm === null && ui._lmMbEcoNote.text === 'game1.hud.ecoPriceUnknown';
    ui._lmMbEcoAct('buy', 'mass_2x_1h', 3);
    const askHtml = String(ui._lmMbEcoHtml());
    const asked = !!ui._lmMbEcoConfirm && sent.length === 0 && askHtml.indexOf('game1.hud.ecoConfirmBuyAcc[3|mass_2x_1h:1|50 coin|140 coin|Bob]') >= 0;
    boostInfo['mass_2x_1h']!.price = 60;
    ui._lmMbEcoAct('confirm', 'mass_2x_1h', 3);
    const changed = sent.length === 0 && ui._lmMbEcoConfirm && ui._lmMbEcoConfirm.offer.price === 60 && ui._lmMbEcoNote.text === 'game1.hud.ecoPriceChanged';
    ui._lmMbEcoAct('confirm', 'mass_2x_1h', 3);
    ui._lmMbEcoAct('confirm', 'mass_2x_1h', 3);
    const bought = sent.join(); sent.length = 0;
    feed(p3, { type: 71, softPurchaseResponseField: { result: 2, purchaseId: 'buy_mass_2x_1h' } });
    const funds = p3._lmEconomy!['results']['buy'];
    ui._lmMbEcoAct('buy', 'mass_2x_1h', 3);
    p3.slotEpoch = 2; /* the slot's account replaced */
    ui._lmMbEcoAct('confirm', 'mass_2x_1h', 3);
    const replaced = sent.join(); sent.length = 0;
    const closedHtml = String(ui._lmMbEcoHtml());
    p3.slotEpoch = 1;
    ui._lmMbEcoToggle(2);
    ui._lmMbEcoAct('boost', 'mass_2x_1h', 2);
    ui._lmMbEcoAct('boost', 'mass_2x_1h', 2);
    const used = sent.join(); sent.length = 0;
    /* a logged-out account (another login generation) closes its panel and its confirmation */
    ui._lmMbEcoAct('buy', 'mass_2x_1h', 2);
    p2.connectionGeneration = 99;
    const loggedOut = String(ui._lmMbEcoHtml()) === '' && ui._lmMbEcoConfirm === null && ui._lmMbEcoSlot === 0;
    check('#236 item 2: a roster purchase goes out only after a confirmation that names the account, boost and exact price, once (a second click sends nothing); a changed price, not enough coins, an unknown price or a replaced / logged-out account send nothing; the server\'s refusal is shown as not enough funds; an owned boost is used once by the panel\'s own account',
        poor && unknownPrice && asked && changed && bought === 'P3:70 buy_mass_2x_1h' && funds && funds.ok === false && funds.code === 2 &&
        replaced === '' && closedHtml === '' && used === 'P2:112 mass_2x_1h' && loggedOut,
        JSON.stringify({ poor, unknownPrice, asked, changed, bought, funds, replaced, closedHtml, used, loggedOut, askHtml }));

    /* #236 review (ECO-R01..R03): same-socket timeouts and late answers on a fresh account P6. Its answers carry
     * no request id (a purchase only its catalog id), so a request that timed out stays out until its late
     * answer or this account's next login, and that late answer settles it, never a younger one */
    type R6 = { ok: boolean; code: number; slot?: number; productId?: string; late?: boolean } | undefined;
    type E6 = Eco & { unanswered: Record<string, unknown>; holdUntil: Record<string, number>; questItems: Record<string, number>; results: Record<string, R6>;
        quests: { type: string; goal: number; until: number }[]; newUser?: boolean };
    const lmx = lm as unknown as { lmUnitEcoSend(u: U, op: string, arg: Record<string, unknown>, now: number): boolean; lmUnitEcoStep(u: U, now: number): number;
        lmUnitEcoBlock?: (s: Eco, op: string, now: number) => string };
    const uix = ui as unknown as { _lmMbEcoWhy?: (s: Eco, op: string, now: number) => string; _lmMbEcoHtml(): string; _lmMbEcoToggle(slot: number): void;
        _lmMbEcoAct(act: string, arg: string, slot: number): void; _lmMbEcoNote: { text: string } | null; _lmMbEcoSlot: number };
    const p6 = mk(6, 11) as U & { player?: boolean; _lmEcoAt?: number };
    p6.player = true;
    login(p6, { userTimedEvents: [{ eventId: 'hourlyBonus', nextAvailableInSeconds: 30000 }] });
    const e6 = () => p6._lmEconomy as unknown as E6;
    const p6Only = () => { const r = sent.filter((x) => x.indexOf('P6:') === 0).join(); sent.length = 0; return r; };
    const blk6 = (op: string) => typeof lmx.lmUnitEcoBlock === 'function' ? lmx.lmUnitEcoBlock(e6(), op, now) : 'no lmUnitEcoBlock';
    const why6 = (op: string) => typeof uix._lmMbEcoWhy === 'function' ? uix._lmMbEcoWhy(e6(), op, now) : 'no _lmMbEcoWhy';
    const pot = (slot: number, status: number, readyIn: number) => ({ slot, status, productId: 'p' + slot, readyAt: now + readyIn });
    sent.length = 0;
    /* open (the review's reproduction): slot 1's open times out; the slots change so slot 3 is the ready one;
     * after the old 2 min hold nothing is opened; the late refusal is slot 1's */
    settings.autoOpenFullPotions = true;
    e6().potions = { 1: pot(1, 3, -1), 2: pot(2, 2, 900000), 3: pot(3, 1, 0) };
    lmx.lmUnitEcoStep(p6, now);
    const openA = p6Only();
    now += 31000;
    lmx.lmUnitEcoStep(p6, now); /* the timeout seen by the account's own timer */
    e6().potions = { 1: pot(1, 2, 900000), 2: pot(2, 2, 900000), 3: pot(3, 3, -1) };
    now += 3 * 60000;
    lmx.lmUnitEcoStep(p6, now);
    const openB = p6Only();
    feed(p6, { type: 125, openPotionForSlotResponseField: { result: 2 } });
    const rOpen = e6().results['open'];
    settings.autoOpenFullPotions = false;
    /* brew: the brew of the slot picked times out, the slot list changes; nothing else is brewed while it is out;
     * its late success is that slot's (its slot list is the account's new state) */
    settings.autobrewing = true;
    e6().potions = { 1: pot(1, 1, 0), 2: pot(2, 1, 0) };
    lmx.lmUnitEcoStep(p6, now);
    const brewA = p6Only();
    const brewSlot = Number(brewA.split(' ')[1]) || 0, otherSlot = brewSlot === 1 ? 2 : 1;
    now += 31000;
    lmx.lmUnitEcoStep(p6, now);
    now += 3 * 60000;
    e6().potions = { [otherSlot]: pot(otherSlot, 1, 0) };
    lmx.lmUnitEcoStep(p6, now);
    const brewB = p6Only();
    feed(p6, { type: 123, brewPotionForSlotResponseField: { result: 1, userPotions: [{ slot: brewSlot, status: 2, productId: 'p', secondsRemaining: 600 }, { slot: otherSlot, status: 1, productId: 'p' }] } });
    const rBrew = e6().results['brew'];
    const brewList = e6().potions && e6().potions![brewSlot] ? e6().potions![brewSlot]!.status : -1;
    settings.autobrewing = false;
    e6().skipEventDue = false;
    /* boost, quest item and purchase (the roster's own requests): a second of a kind while the first is out is
     * refused by the one rule, also for a direct call; the timer that times it out is armed with the roster closed */
    e6().boosts = { mass_2x_1h: 2, xp_2x_1h: 1 };
    e6().questItems = { quest_a: 1, quest_b: 1 };
    const tB = now;
    (p6 as unknown as { _lmEcoTimer: number })._lmEcoTimer = 0; /* its earlier timer fired (none fires here) */
    const sB1 =lmx.lmUnitEcoSend(p6, 'boost', { productId: 'mass_2x_1h' }, now);
    const armed = p6._lmEcoAt === tB + 30000;
    const sQ1 = lmx.lmUnitEcoSend(p6, 'quest', { productId: 'quest_a' }, now);
    const sY1 = lmx.lmUnitEcoSend(p6, 'buy', { productId: 'mass_2x_1h', purchaseId: 'buy_mass_2x_1h', price: 60, currency: 'coin' }, now);
    now += 31000;
    const blkBoost = blk6('boost'), blkBuy = blk6('buy'), whyBuy = why6('buy');
    const sB2 = lmx.lmUnitEcoSend(p6, 'boost', { productId: 'xp_2x_1h' }, now);
    const sQ2 = lmx.lmUnitEcoSend(p6, 'quest', { productId: 'quest_b' }, now);
    const sY2 = lmx.lmUnitEcoSend(p6, 'buy', { productId: 'mass_2x_1h', purchaseId: 'buy_mass_2x_1h', price: 60, currency: 'coin' }, now);
    /* the roster: a confirmed purchase while one is out sends nothing and says why */
    uix._lmMbEcoToggle(6);
    uix._lmMbEcoAct('buy', 'mass_2x_1h', 6);
    uix._lmMbEcoAct('confirm', 'mass_2x_1h', 6);
    const rosterBuy = uix._lmMbEcoNote ? uix._lmMbEcoNote.text : '';
    const outHtml = String(uix._lmMbEcoHtml());
    const manualSent = p6Only();
    feed(p6, { type: 113, activateBoostResponseField: { userBoostItem: { productId: 'mass_2x_1h', expiresInSeconds: 3600 } } });
    feed(p6, { type: 115, activateQuestResponseField: { userQuest: { productId: 'quest_a', type: 'food', goal: 50, expiresInSeconds: 3600 } } });
    feed(p6, { type: 71, softPurchaseResponseField: { result: 1, purchaseId: 'buy_mass_2x_1h' } });
    const rBoost = e6().results['boost'], rQuest = e6().results['quest'], rBuy = e6().results['buy'];
    check('#236 ECO-R01: an open, a brew, a boost, a quest item and a purchase that timed out on the same socket stay out (nothing else of the kind is sent, 3 min later neither, also not by a direct call or the roster, which says why); each late answer settles its own request (slot / product), marked late; a confirmed brew\'s slot list is the account\'s state',
        openA === 'P6:124 1' && openB === '' && !!rOpen && rOpen.slot === 1 && rOpen.code === 2 && rOpen.late === true &&
        /^P6:122 [12]$/.test(brewA) && brewB === '' && !!rBrew && rBrew.ok === true && rBrew.slot === brewSlot && rBrew.late === true && brewList === 2 &&
        sB1 && sQ1 && sY1 && armed && blkBoost === 'unanswered' && blkBuy === 'unanswered' && whyBuy === 'game1.hud.ecoBlkUnanswered' &&
        !sB2 && !sQ2 && !sY2 && rosterBuy === 'game1.hud.ecoBlkUnanswered' && outHtml.indexOf('game1.hud.ecoLastUnanswered') >= 0 &&
        manualSent === 'P6:112 mass_2x_1h,P6:114 quest_a,P6:70 buy_mass_2x_1h' &&
        !!rBoost && rBoost.ok && rBoost.productId === 'mass_2x_1h' && rBoost.late === true && !!rQuest && rQuest.ok && rQuest.productId === 'quest_a' && rQuest.late === true &&
        !!rBuy && rBuy.ok && rBuy.late === true && Object.keys(e6().unanswered || {}).length === 0,
        JSON.stringify({ openA, openB, rOpen, brewA, brewB, rBrew, brewList, sB1, sQ1, sY1, armed, blkBoost, blkBuy, whyBuy, sB2, sQ2, sY2, rosterBuy, manualSent, rBoost, rQuest, rBuy }));

    /* ECO-R02: the three timed events go one at a time; an answer without an event id settles the one that is out
     * without a confirmed outcome; an answer naming another event settles nothing; a next time alone is "not
     * available yet", never a success; only wallet items (the hourly bonus: coins) confirm a reward */
    e6().events['hourlyBonus'] = now;
    e6().quests = []; /* quest_a done: a daily quest may be asked (ECO-R05: never while a quest runs) */
    lmx.lmUnitEcoStep(p6, now);
    const tHourly = p6Only();
    const dqBusy = blk6('dailyQuest');
    const dqWhile = lmx.lmUnitEcoSend(p6, 'dailyQuest', {}, now);
    feed(p6, { type: 111, activateTimedEventResponseField: {} });
    const rAnon = e6().results['hourly'];
    const dqSent = lmx.lmUnitEcoSend(p6, 'dailyQuest', {}, now);
    feed(p6, { type: 111, activateTimedEventResponseField: { userTimedEvent: { eventId: 'hourlyBonus', nextAvailableInSeconds: 3600 }, productUpdates: [{ userWalletItem: { type: 1, productId: 'coin', amount: 300 } }] } });
    const dqStill = !!e6().pending['dailyQuest'] && e6().coins === 300;
    feed(p6, { type: 111, activateTimedEventResponseField: { userTimedEvent: { eventId: 'dailyQuest', nextAvailableInSeconds: 80000 } } });
    const rDq = e6().results['dailyQuest'];
    now += 121000;
    e6().events['dailyQuest'] = now; /* its next time come (ECO-R05: never before it) */
    const dqAgain = lmx.lmUnitEcoSend(p6, 'dailyQuest', {}, now);
    feed(p6, { type: 111, activateTimedEventResponseField: { userTimedEvent: { eventId: 'dailyQuest', nextAvailableInSeconds: 86400 }, productUpdates: [{ userWalletItem: { type: 4, productId: 'quest_c', amount: 1 } }] } });
    const rDq2 = e6().results['dailyQuest'];
    const timedSent = p6Only();
    check('#236 ECO-R02: hourly, daily quest and skip-brew requests go one at a time; an anonymous answer settles the one out as answered without a confirmed reward; an answer naming another event settles nothing (its state still counts); a next time alone is "not available yet"; a reward is confirmed only by its wallet items',
        tHourly === 'P6:110 hourlyBonus' && dqBusy === 'busy' && !dqWhile && !!rAnon && rAnon.ok === false && rAnon.code === 0 &&
        dqSent && dqStill && !!rDq && rDq.ok === false && rDq.code === 3 && dqAgain && !!rDq2 && rDq2.ok === true && rDq2.code === 1 &&
        timedSent === 'P6:110 dailyQuest,P6:110 dailyQuest',
        JSON.stringify({ tHourly, dqBusy, dqWhile, rAnon, dqSent, dqStill, rDq, dqAgain, rDq2, timedSent }));

    /* ECO-R03: a refusal's hold binds every entry point: a direct call, the roster (its button off with the reason)
     * and the skip-brew event; it ends at its time; the account's next login (a new economy) ends what was out */
    const sR = lmx.lmUnitEcoSend(p6, 'boost', { productId: 'mass_2x_1h' }, now);
    feed(p6, { type: 113, activateBoostResponseField: {} });
    const rRef = e6().results['boost'];
    const heldDirect = lmx.lmUnitEcoSend(p6, 'boost', { productId: 'mass_2x_1h' }, now);
    const heldBlk = blk6('boost'), heldWhy = why6('boost');
    const heldHtml = String(uix._lmMbEcoHtml());
    const heldBtn = /data-lm-mb-eco-act="boost" data-lm-mb-eco-arg="mass_2x_1h" disabled title="game1\.hud\.ecoBlkHold\[/.test(heldHtml);
    e6().holdUntil['skipEvent'] = now + 60000;
    e6().skipEventDue = true;
    lmx.lmUnitEcoStep(p6, now);
    const skipHeld = p6Only();
    now += 121000;
    const afterHold = lmx.lmUnitEcoSend(p6, 'boost', { productId: 'mass_2x_1h' }, now);
    lmx.lmUnitEcoStep(p6, now);
    const skipAfter = p6Only();
    now += 31000;
    const outBefore = blk6('boost');
    p6.connectionGeneration = 12;
    login(p6, {});
    const newLogin = blk6('boost');
    check('#236 ECO-R03: a refused kind\'s hold is enforced for a direct call, the roster (button off, reason shown) and the skip-brew event alike, and ends at its time; a request still out ends with the account\'s next login',
        sR && !!rRef && rRef.ok === false && !heldDirect && heldBlk === 'hold' && /^game1\.hud\.ecoBlkHold\[/.test(heldWhy) && heldBtn &&
        skipHeld === 'P6:112 mass_2x_1h' && afterHold && skipAfter === 'P6:112 mass_2x_1h,P6:110 potionSkipBrew' && outBefore === 'unanswered' && newLogin === '',
        JSON.stringify({ sR, rRef, heldDirect, heldBlk, heldWhy, heldBtn, skipHeld, afterHold, skipAfter, outBefore, newLogin }));

    /* #236 review 7711084186 ECO-R14 (inert fixtures): a boost answer names its product. A legitimate answer settles its
     * own request; a duplicate of the first answer arriving while a second product's request is out settles and
     * confirms nothing (the second stays out, its last result is still the first product's) while the account's state
     * still takes the item; the second's own answer then settles it; a late answer of another product leaves the
     * unanswered request out; an answer with no product (a refusal) keeps the order rule */
    e6().boosts = { mass_2x_1h: 3, xp_2x_1h: 2 };
    e6().holdUntil = {};
    const massAns = { type: 113, activateBoostResponseField: { userBoostItem: { productId: 'mass_2x_1h', expiresInSeconds: 3600 } } };
    const r14a = lmx.lmUnitEcoSend(p6, 'boost', { productId: 'mass_2x_1h' }, now);
    feed(p6, massAns);
    const r14First = e6().results['boost'];
    const r14b = lmx.lmUnitEcoSend(p6, 'boost', { productId: 'xp_2x_1h' }, now);
    feed(p6, massAns);
    const r14Dup = e6().results['boost'], r14DupOut = !!e6().pending['boost'] && blk6('boost') === 'pending';
    feed(p6, { type: 113, activateBoostResponseField: { userBoostItem: { productId: 'xp_2x_1h', expiresInSeconds: 3600 } } });
    const r14Own = e6().results['boost'], r14OwnOut = !!e6().pending['boost'];
    const r14c = lmx.lmUnitEcoSend(p6, 'boost', { productId: 'xp_2x_1h' }, now);
    now += 31000;
    const r14Late = blk6('boost');
    feed(p6, massAns);
    const r14LateRes = e6().results['boost'];
    const r14LateKept = !!e6().unanswered['boost'] && !!r14LateRes && r14LateRes.code === -1 && r14LateRes.productId === 'xp_2x_1h';
    feed(p6, { type: 113, activateBoostResponseField: {} });
    const r14Anon = e6().results['boost'];
    sent.length = 0;
    check('#236 review 7711084186 ECO-R14: a boost answer settles only the request of the product it names: a duplicate of an earlier answer neither settles nor confirms a younger request of another product (also a late one), its own answer does; an answer with no product keeps the order rule',
        r14a && !!r14First && r14First.ok && r14First.productId === 'mass_2x_1h' &&
        r14b && r14Dup === r14First && r14DupOut &&
        !!r14Own && r14Own.ok && r14Own.productId === 'xp_2x_1h' && !r14OwnOut &&
        r14c && r14Late === 'unanswered' && r14LateKept && !!r14Anon && r14Anon.ok === false && r14Anon.productId === 'xp_2x_1h' && r14Anon.late === true,
        JSON.stringify({ r14a, r14First, r14b, r14Dup, r14DupOut, r14Own, r14OwnOut, r14c, r14Late, r14LateKept, r14Anon }));

    /* #236 review ECO-R05 on a fresh account P7: the panel is the login it was opened on (a reconnect or a new login
     * in the same slot closes it, nothing is sent for the new one); a purchase names the saved account and is
     * refused for an account this device does not list or that changed after the confirmation was asked; each
     * kind's own conditions are read again right before it goes out, also for a direct call */
    const p7 = mk(7, 13);
    accKnown[7] = 'Dora';
    login(p7, {});
    const e7 = () => p7._lmEconomy as unknown as E6;
    const p7Only = () => { const r = sent.filter((x) => x.indexOf('P7:') === 0).join(); sent.length = 0; return r; };
    const note7 = () => uix._lmMbEcoNote ? uix._lmMbEcoNote.text : '';
    sent.length = 0;
    e7().boosts = { mass_2x_1h: 1 };
    uix._lmMbEcoToggle(7);
    const opened7 = String(uix._lmMbEcoHtml()) !== '';
    p7.connectionGeneration = 14; /* the same slot reconnects and logs in again */
    login(p7, {});
    e7().boosts = { mass_2x_1h: 1 };
    uix._lmMbEcoAct('boost', 'mass_2x_1h', 7);
    const reconSent = p7Only(), reconNote = note7(), reconHtml = String(uix._lmMbEcoHtml());
    uix._lmMbEcoToggle(7);
    feed(p7, { type: 11, loginResponseField: { userWallet: [{ type: 1, productId: 'coin', amount: 500 }] } }); /* another login on the same socket */
    e7().boosts = { mass_2x_1h: 1 };
    uix._lmMbEcoAct('boost', 'mass_2x_1h', 7);
    const reloginSent = p7Only(), reloginHtml = String(uix._lmMbEcoHtml());
    uix._lmMbEcoToggle(7);
    delete accKnown[7];
    uix._lmMbEcoAct('buy', 'mass_2x_1h', 7);
    const unkConfirm = (ui._lmMbEcoConfirm === null), unkNote = note7();
    accKnown[7] = 'Dora';
    uix._lmMbEcoAct('buy', 'mass_2x_1h', 7);
    const askDora = String(uix._lmMbEcoHtml()).indexOf('game1.hud.ecoConfirmBuyAcc[7|mass_2x_1h:1|60 coin|500 coin|Dora]') >= 0;
    accKnown[7] = 'Eve'; /* the slot's unit signed in with another saved account meanwhile */
    const swapHtml = String(uix._lmMbEcoHtml());
    uix._lmMbEcoAct('confirm', 'mass_2x_1h', 7);
    const swapSent = p7Only(), swapNote = note7();
    accKnown[7] = 'Dora';
    /* direct calls: a daily quest not while a quest runs, not before its time, not for a new user; a quest item
     * not while a quest runs nor without one; a boost only while owned */
    e7().quests = [{ type: 'food', goal: 5, until: now + 60000 }];
    e7().questItems = { quest_x: 1 };
    const dqQuestOn = lmx.lmUnitEcoSend(p7, 'dailyQuest', {}, now), qQuestOn = lmx.lmUnitEcoSend(p7, 'quest', { productId: 'quest_x' }, now);
    e7().quests = [];
    e7().events['dailyQuest'] = now + 60000;
    const dqEarly = lmx.lmUnitEcoSend(p7, 'dailyQuest', {}, now);
    e7().events['dailyQuest'] = now;
    e7().newUser = true;
    const dqNew = lmx.lmUnitEcoSend(p7, 'dailyQuest', {}, now);
    e7().newUser = false;
    e7().questItems = {};
    const qNone = lmx.lmUnitEcoSend(p7, 'quest', { productId: 'quest_x' }, now);
    e7().boosts = {};
    const bNone = lmx.lmUnitEcoSend(p7, 'boost', { productId: 'mass_2x_1h' }, now);
    const dqOk = lmx.lmUnitEcoSend(p7, 'dailyQuest', {}, now);
    const condSent = p7Only();
    check('#236 review ECO-R05: a panel opened on one login sends nothing for the slot\'s next login (reconnect or another login on the same socket) and closes; a paid confirmation names the saved account, is not offered for an account this device does not list and is refused when the account changed; a daily quest, a quest item and a boost are refused unless their own conditions hold right before sending',
        opened7 && reconSent === '' && reconNote === 'game1.hud.ecoStale' && reconHtml === '' && reloginSent === '' && reloginHtml === '' &&
        unkConfirm && unkNote === 'game1.hud.ecoAccUnknown' && askDora && swapHtml.indexOf('ecoConfirmBuyAcc') < 0 && swapSent === '' && swapNote === 'game1.hud.ecoStale' &&
        !dqQuestOn && !qQuestOn && !dqEarly && !dqNew && !qNone && !bNone && dqOk && condSent === 'P7:110 dailyQuest',
        JSON.stringify({ opened7, reconSent, reconNote, reconHtml, reloginSent, reloginHtml, unkConfirm, unkNote, askDora, swapSent, swapNote, dqQuestOn, qQuestOn, dqEarly, dqNew, qNone, bNone, dqOk, condSent }));

    /* #236 review ECO-R04 (P7 continued): a timed event's reward is confirmed only by its own item growing (the
     * daily quest: a quest item; the hourly bonus: coins above a known balance); an answer without the event's
     * next time holds the kind instead of asking again at the next step */
    feed(p7, { type: 111, activateTimedEventResponseField: { productUpdates: [{ userWalletItem: { type: 1, productId: 'coin', amount: 900 } }] } });
    const rDqCoin = e7().results['dailyQuest'];
    const dqHeld = (e7().holdUntil['dailyQuest'] || 0) >= now + 120000;
    e7().events['hourlyBonus'] = now;
    lmx.lmUnitEcoStep(p7, now);
    const h1 = p7Only();
    feed(p7, { type: 111, activateTimedEventResponseField: { productUpdates: [{ userWalletItem: { type: 1, productId: 'coin', amount: 900 } }] } });
    const rSame = e7().results['hourly'];
    lmx.lmUnitEcoStep(p7, now + 1000);
    const noRepeat = p7Only();
    now += 601000;
    lmx.lmUnitEcoStep(p7, now);
    const h2 = p7Only();
    feed(p7, { type: 111, activateTimedEventResponseField: { productUpdates: [{ userWalletItem: { type: 4, productId: 'quest_y', amount: 1 } }] } });
    const rOther = e7().results['hourly'];
    now += 601000;
    lmx.lmUnitEcoStep(p7, now);
    const h3 = p7Only();
    feed(p7, { type: 111, activateTimedEventResponseField: { productUpdates: [{ userWalletItem: { type: 1, productId: 'coin', amount: 950 } }] } });
    const rMore = e7().results['hourly'];
    const heldAfterOk = (e7().holdUntil['hourly'] || 0) >= now + 600000;
    lmx.lmUnitEcoStep(p7, now + 1000);
    const noRepeatOk = p7Only();
    now += 601000;
    e7().coins = null; /* the balance not known */
    lmx.lmUnitEcoStep(p7, now);
    const h4 = p7Only();
    feed(p7, { type: 111, activateTimedEventResponseField: { productUpdates: [{ userWalletItem: { type: 1, productId: 'coin', amount: 1000 } }] } });
    const rUnknown = e7().results['hourly'];
    check('#236 review ECO-R04: coins do not confirm a daily quest; an unchanged balance, another kind\'s item or an unknown balance do not confirm the hourly bonus, coins above the known balance do; an answer with no next time holds the kind (no repeat at the next step)',
        !!rDqCoin && rDqCoin.ok === false && rDqCoin.code === 0 && dqHeld && h1 === 'P7:110 hourlyBonus' && !!rSame && rSame.ok === false && rSame.code === 0 && noRepeat === '' &&
        h2 === 'P7:110 hourlyBonus' && !!rOther && rOther.ok === false && h3 === 'P7:110 hourlyBonus' && !!rMore && rMore.ok === true && rMore.code === 1 && heldAfterOk && noRepeatOk === '' &&
        h4 === 'P7:110 hourlyBonus' && !!rUnknown && rUnknown.ok === false,
        JSON.stringify({ rDqCoin, dqHeld, h1, rSame, noRepeat, h2, rOther, h3, rMore, heldAfterOk, noRepeatOk, h4, rUnknown }));

    /* #236 review 7701342500 ECO-R08 (P7 continued): the real lmMbPaccName (mb-login.js) with the Streamer Mode owner
     * (LM.ui.streamer): an open purchase confirmation names the account as it is named now, at every render (Streamer
     * Mode on: the provider only, off: the name again); the confirmation keeps the account id, never its name; another
     * account or Cancel ends it */
    {
        const mlSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'spect', 'mb-login.js'), 'utf8');
        const nameSrc = (/function lmMbPaccName\([\s\S]*?\n\}\n/.exec(mlSrc) || [''])[0];
        let streamOn = false;
        ectx['LM'] = { ui: { streamer: { isActive: () => streamOn } } };
        const realName = vm.runInContext('(' + nameSrc.replace(/^function lmMbPaccName/, 'function') + ')', ectx) as (a: { name?: string } | null, p: string) => string;
        const wasName = ectx['lmMbPaccName'], wasList = ectx['lmMbAccList'];
        ectx['lmMbAccList'] = () => units.filter((u) => !!accKnown[u.slotId]).map((u) => ({ id: 'acc-' + accKnown[u.slotId], name: accKnown[u.slotId], provider: 'google', unit: u }));
        ectx['lmMbPaccName'] = realName;
        if (uix._lmMbEcoSlot === 7) uix._lmMbEcoToggle(7);
        uix._lmMbEcoToggle(7);
        e7().coins = 900;
        uix._lmMbEcoAct('buy', 'mass_2x_1h', 7);
        const conf = () => (ui as unknown as { _lmMbEcoConfirm: Record<string, unknown> | null })._lmMbEcoConfirm;
        const named = String(uix._lmMbEcoHtml());
        streamOn = true;
        const masked = String(uix._lmMbEcoHtml());
        streamOn = false;
        const unmasked = String(uix._lmMbEcoHtml());
        const c8 = conf();
        const noNameKept = !!c8 && !('label' in c8) && c8['acc'] === 'acc-Dora';
        accKnown[7] = 'Eve';
        const changedHtml = String(uix._lmMbEcoHtml());
        const changedGone = conf() === null;
        accKnown[7] = 'Dora';
        uix._lmMbEcoAct('buy', 'mass_2x_1h', 7);
        streamOn = true;
        uix._lmMbEcoAct('cancel', '', 7);
        const cancelHtml = String(uix._lmMbEcoHtml());
        streamOn = false;
        const sent8 = p7Only();
        /* #236 review 7707536142 ECO-R11: a confirmation already on the screen (the box the last paint wrote) is
         * cancelled and replaced at the Streamer Mode change itself (the streamerChange hook), while a chip tap is
         * held and before any roster paint; the reverse change does the same; Confirm then sends nothing; with no
         * confirmation the change does nothing */
        const has0 = (h: string, s: string) => h.indexOf(s) >= 0;
        const ux = ui as unknown as { _lmMbEcoPrivacy?: () => void; _lmMbRosterEl: unknown; _lmMbRosterTap: unknown; _lmMbRosterLast: unknown; _lmMbEcoNote: { text: string } | null };
        const mount = () => {
            const html = String(uix._lmMbEcoHtml());
            const m = /<div class="lm-mb-eco-confirm">[\s\S]*?<\/div>/.exec(html);
            const box = { className: 'lm-mb-eco-confirm', textContent: m ? m[0] : '' };
            ux._lmMbRosterEl = { querySelectorAll: (s: string) => (m && s === '.lm-mb-eco-confirm' && box.className === 'lm-mb-eco-confirm' ? [box] : []) };
            ux._lmMbRosterLast = html;
            return box;
        };
        const streamerChange = (on: boolean) => { streamOn = on; if (typeof ux._lmMbEcoPrivacy === 'function') ux._lmMbEcoPrivacy(); };
        uix._lmMbEcoAct('buy', 'mass_2x_1h', 7);
        const box11 = mount();
        const mountedNamed = has0(box11.textContent, '|Dora]');
        ux._lmMbRosterTap = { held: true }; /* a chip tap held: the paint is put off */
        streamerChange(true);
        const onBox = { cls: box11.className, dora: has0(box11.textContent, 'Dora'), confirmBtn: has0(box11.textContent, 'data-lm-mb-eco-act="confirm"'), text: box11.textContent };
        const onGone = conf() === null, onRepaint = ux._lmMbRosterLast === null;
        uix._lmMbEcoAct('confirm', 'mass_2x_1h', 7);
        const onSent = p7Only();
        uix._lmMbEcoAct('buy', 'mass_2x_1h', 7);
        const box11b = mount();
        const mountedMasked = !has0(box11b.textContent, 'Dora') && has0(box11b.textContent, 'ecoConfirmBuyAcc[');
        streamerChange(false);
        const offBox = { cls: box11b.className, text: box11b.textContent };
        const offGone = conf() === null;
        uix._lmMbEcoAct('confirm', 'mass_2x_1h', 7);
        const offSent = p7Only();
        ux._lmMbEcoNote = null;
        mount();
        streamerChange(true);
        const idleNote = ux._lmMbEcoNote;
        streamOn = false;
        ux._lmMbRosterTap = null;
        const hookSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'app', 'app-multibox-roster.js'), 'utf8');
        const r11 = {
            mountedNamed, onBox, onGone, onRepaint, onSent, mountedMasked, offBox, offGone, offSent, idleNote,
            hook: /_lmHooks\.on\('streamerChange', function \(\) \{ application\._lmMbEcoPrivacy\(\); \}\)/.test(hookSrc)
        };
        check('#236 review 7707536142 ECO-R11: a Streamer Mode change (on, and back off) cancels a purchase confirmation already on the screen at once (its box no longer names the account nor offers Confirm, also with a chip tap held and before the next roster paint); Confirm then sends nothing; with no confirmation it changes nothing',
            r11.hook && mountedNamed && onBox.cls === 'lm-mb-eco-note' && !onBox.dora && !onBox.confirmBtn && onBox.text === 'game1.hud.ecoPrivacyChanged' && onGone && onRepaint && onSent === '' &&
            mountedMasked && offBox.cls === 'lm-mb-eco-note' && offBox.text === 'game1.hud.ecoPrivacyChanged' && offGone && offSent === '' && idleNote === null,
            JSON.stringify(r11));
        ux._lmMbRosterEl = null;
        ectx['lmMbPaccName'] = wasName; ectx['lmMbAccList'] = wasList;
        const has = (h: string, s: string) => h.indexOf(s) >= 0;
        check('#236 review 7701342500 ECO-R08: an open purchase confirmation names the account as the Streamer Mode owner names it at each render (on: the provider only, the name nowhere in the panel; off again: the name); it keeps the account id, not the name; another account or Cancel ends it; nothing is sent',
            has(named, '|Dora]') && has(masked, 'ecoConfirmBuyAcc[') && has(masked, 'game2.mbAcc.unnamed[Google]') && !has(masked, 'Dora') &&
            has(unmasked, '|Dora]') && noNameKept && !has(changedHtml, 'ecoConfirmBuyAcc') && !has(changedHtml, 'Dora') && changedGone && !has(cancelHtml, 'ecoConfirmBuyAcc') && sent8 === '',
            JSON.stringify({ named: has(named, '|Dora]'), masked, unmasked: has(unmasked, '|Dora]'), noNameKept, changedGone, cancelHtml: has(cancelHtml, 'ecoConfirmBuyAcc'), sent8 }));
    }

    /* #236 review 7701342500 ECO-R09 (P7 continued): the free coins line says "available" only when the economy
     * owner's rule lets this account ask now on a confirmed login: held (an unconfirmed outcome: past due but on
     * hold), busy (another reward request out), pending, unanswered, cooldown, unknown and a login not confirmed
     * each say so */
    {
        const free = () => { const m = /game1\.hud\.ecoFree\[([^\]]*\]?)\]/.exec(String(uix._lmMbEcoHtml())); return m ? m[1]! : ''; };
        const e = e7();
        const clear = () => { e.pending = {}; e.unanswered = {}; e.holdUntil = {}; p7.ready = true; e.events['hourlyBonus'] = now - 1000; };
        const out = { op: 'dailyQuest', at: now, slot: 0, productId: '', purchaseId: '', price: 0, currency: '' };
        clear(); e.holdUntil['hourly'] = now + 600000;
        e.results['hourly'] = { ok: false, code: 0, at: now } as unknown as R6;
        const held = free();
        clear(); e.pending['dailyQuest'] = out;
        const busy = free();
        clear(); e.pending['hourly'] = Object.assign({}, out, { op: 'hourly' });
        const pending = free();
        clear(); e.unanswered['hourly'] = Object.assign({}, out, { op: 'hourly' });
        const unanswered = free();
        clear(); e.events['hourlyBonus'] = now + 20 * 60000;
        const cooldown = free();
        clear(); delete e.events['hourlyBonus'];
        const unknown = free();
        clear(); p7.ready = false;
        const notReady = free();
        clear();
        const available = free();
        check('#236 review 7701342500 ECO-R09: the free coins say available only when the account may ask now on a confirmed login; held, busy, pending, unanswered, cooldown, unknown and not-confirmed each say so',
            held === 'game1.hud.ecoFreeHeld[10m]' && busy === 'game1.hud.ecoFreeBusy' && pending === 'game1.hud.ecoPending' && unanswered === 'game1.hud.ecoUnanswered' &&
            cooldown === 'game1.hud.ecoNextIn[20m]' && unknown === 'game1.hud.ecoUnknown' && notReady === 'game1.hud.ecoFreeNotReady' && available === 'game1.hud.ecoAvailable',
            JSON.stringify({ held, busy, pending, unanswered, cooldown, unknown, notReady, available }));
    }
}

// video skins (core/app/video-skins.js lmVideoSkinRegistry) on a Multibox switch and a unit's close, with
// a virtual clock (its 500 ms tick, animation frames) and fake <video> elements: the switch ramps the two
// volumes over RAMP ms (they were set in one step), a new decision during a ramp starts from where it is,
// the master mute and a hidden tab are respected, a closed unit's video fades out, then is paused and freed
// once its cells are no longer drawn (it waited a minute), and a video another of our players still shows
// keeps its sound
if (groups.on()) {
    const regSrc = testHelpers.needBlock(v4, 'function lmVideoSkinRegistry(', 'ogario.v4.js');
    interface VsVideo {
        volume: number; vols: number[]; paused: boolean; ended: boolean; readyState: number; videoWidth: number; error: null; src: string;
        pauses: number; pausedAt: number; volAtPause: number; loads: number; play(): Promise<void>; pause(): void; load(): void; removeAttribute(n: string): void;
        addEventListener(t: string, f: () => void): void; removeEventListener(t: string, f: () => void): void;
    }
    interface VsOwn { nick: string; skinURL: string; unit: null; slot: number; others: string[]; otherUrls: string[]; slots: Array<{ slot: number; nick: string }> }
    interface VsReg { draw(url: string, nick: string, slot?: number): unknown; presented(url: string, nick: string, slot?: number, gpu?: boolean): void; frame(route: number): void;
        eligible(nick: string): boolean; eligibleCount?(): number; streamed?(url: string): boolean;
        tick(): void; state(url: string): { closing: boolean; ramp: { from: number; to: number; at: number; vis?: boolean } | null } | undefined;
        size(): number; RAMP: number; retire(url: string): boolean; running(): boolean }
    /* a top 5 row; #255: a teammate's row with his players (_lmSlots: each by its own nick and mass) */
    type VsRow = { nick: string; mass: number; _lmSlots?: Array<{ nick: string; mass: number }>; _lmMassUnknown?: boolean; _lmAggExact?: boolean };
    const fakeVideo = (url: string, now: () => number): VsVideo => {
        let vol = 0;
        const v: VsVideo = {
            volume: 0, vols: [], paused: true, ended: false, readyState: 4, videoWidth: 64, error: null, src: url, pauses: 0, pausedAt: 0, volAtPause: -1, loads: 0,
            play() { v.paused = false; return Promise.resolve(); },
            pause() { if (!v.paused) { v.pauses++; v.pausedAt = now(); v.volAtPause = vol; } v.paused = true; },
            load() { v.loads++; },
            removeAttribute(n: string) { if (n === 'src') v.src = ''; },
            addEventListener() { }, removeEventListener() { }
        };
        Object.defineProperty(v, 'volume', { get: () => vol, set: (x: number) => { vol = x; v.vols.push(x); } });
        return v;
    };
    /* syncPlay: play() settles at once (a thenable): the runs are synchronous, so a promise's settlement never
     * comes and a run longer than the 8 s play deadline would give the attempt up (a pause of its own) */
    /* stream / retired: as video-skins.js's env (#245: a live camera skin's key; one whose stream ended) */
    const vsRig = (opt: { master?: () => number; hidden?: () => boolean; music2?: () => boolean; top5?: VsRow[]; syncPlay?: boolean; proportional?: boolean;
        stream?: (url: string) => boolean; retired?: (url: string) => boolean }) => {
        const clock: { now: number; timers: Array<{ f: () => void; at: number }>; frames: Array<(now: number) => void> } = { now: 160000, timers: [], frames: [] };
        const videos = new Map<string, VsVideo>(), made = new Map<string, number>(), freed: Array<{ url: string; at: number }> = [];
        const live = new Set<number>(), cancelled = new Set<number>();
        let seq = 0, maxFrames = 0, framesAsked = 0;
        const rig = {
            clock, videos, made, freed,
            own: null as VsOwn | null,
            /* url, nick, slot and (optional) shown: the renderer then presents its picture with the cell's body in the viewport (#244: presented after the draw) */
            draws: [] as Array<[string, string, number, boolean?]>,
            maxFrames: () => maxFrames, framesAsked: () => framesAsked,
            reg: null as unknown as VsReg,
            /* the renderer completes its frames (#244 R244-04 / R244-06: frame(2), submitted, after the draws); false: frames stall */
            frames: true,
            /* the outcome of the frames (frame(route), R244-06): 2 submitted, 1 Canvas2D only, 0 failed */
            route: 2,
            /* one renderer frame: its draws and shows, then its outcome (none while frames stall) */
            pass() {
                for (const d of rig.draws) { rig.reg.draw(d[0], d[1], d[2]); if (d[3]) rig.reg.presented(d[0], d[1], d[2]); }
                if (rig.frames) rig.reg.frame(rig.route);
            },
            /* ms in 16 ms frames: the renderer draws, completes the frame, then the clock runs (tick, ramp frames); each() after a frame */
            run(ms: number, each?: () => void) {
                for (let t = 0; t < ms; t += 16) {
                    rig.pass();
                    advanceClock(clock, 16);
                    if (each) each();
                }
            }
        };
        const env = {
            now: () => clock.now,
            createVideo: (url: string) => {
                const v = fakeVideo(url, () => clock.now);
                if (opt.syncPlay) v.play = () => { v.paused = false; return { then(ok: () => void) { ok(); } } as unknown as Promise<void>; };
                videos.set(url, v); made.set(url, (made.get(url) || 0) + 1); return v; },
            onFree: (url: string) => { freed.push({ url, at: clock.now }); },
            keep: () => false,
            stream: (url: string) => (opt.stream ? opt.stream(url) : false),
            retired: (url: string) => (opt.retired ? opt.retired(url) : false),
            startTimer: (fn: () => void, ms: number) => {
                const id = ++seq; live.add(id);
                const arm = (): void => { clock.timers.push({ f: () => { if (live.has(id)) { fn(); arm(); } }, at: clock.now + ms }); };
                arm();
                return id;
            },
            clearTimer: (id: number) => { live.delete(id); },
            top5: () => opt.top5 || [],
            own: () => rig.own,
            settings: () => ({ music2: opt.music2 ? opt.music2() : true, proportional: !!opt.proportional, level: 0.8 }),
            mixVol: (v: number) => v * (opt.master ? opt.master() : 1),
            frame: (fn: () => void) => {
                const id = ++seq; framesAsked++;
                clock.frames.push(() => { if (!cancelled.has(id)) fn(); });
                maxFrames = Math.max(maxFrames, clock.frames.length);
                return id;
            },
            cancelFrame: (id: number) => { cancelled.add(id); },
            hidden: opt.hidden || (() => false)
        };
        const vctx = vm.createContext({});
        rig.reg = (vm.runInContext('(' + regSrc + ')', vctx) as (e: typeof env) => VsReg)(env);
        return rig;
    };
    /* P1 (nick A) and its unit P2 (nick B, slot 2); controlled: the one whose sound plays */
    const ownOf = (ctl: number, u1: string, u2: string, p2Open = true): VsOwn => ({
        nick: ctl === 2 ? 'B' : 'A', skinURL: ctl === 2 ? u2 : u1, unit: null, slot: ctl,
        others: p2Open ? [ctl === 2 ? 'A' : 'B'] : [], otherUrls: p2Open ? [ctl === 2 ? u1 : u2] : [],
        slots: p2Open ? [{ slot: 1, nick: 'A' }, { slot: 2, nick: 'B' }] : [{ slot: 1, nick: 'A' }]
    });
    const EPS = 1e-9, LEVEL = 0.8;
    const mono = (s: number[], up: boolean): boolean => s.every((x, i) => i === 0 || (up ? x >= (s[i - 1] as number) - EPS : x <= (s[i - 1] as number) + EPS));
    const between = (s: number[]): number => s.filter((x) => x > EPS && x < LEVEL - EPS).length;
    const maxStep = (s: number[], from: number): number => s.reduce((m, x, i) => Math.max(m, Math.abs(x - (i ? s[i - 1] as number : from))), 0);
    /* one frame's share of a full ramp, and a little: a larger step is a jump */
    const STEP = LEVEL * 17 / 300 + 1e-6;

    /* DCE-25-A6-09: explicit retirement of the last camera removes
     * the registry and its sweep immediately, without unloading its stream. */
    {
        let retired = false;
        const r = vsRig({ stream: u => u === 'cam', retired: u => u === 'cam' && retired });
        r.own = ownOf(1, 'cam', '');
        r.reg.draw('cam', 'A', 1);
        const camera = r.videos.get('cam')!;
        const running = r.reg.running();
        retired = true;
        const removed = r.reg.retire('cam');
        check('DCE-25-A6-09: last camera retirement stops sweeper immediately, stream remains owner-managed',
            running && removed && !r.reg.running() && r.reg.size() === 0 && camera.src === 'cam' && camera.loads === 0);
    }
    /* the switch P1 -> P2: a cross-fade over RAMP, each frame a small step, ending at the level and 0 */
    {
        const r = vsRig({});
        r.own = ownOf(1, 'u1', 'u2');
        r.draws = [['u1', 'A', 1], ['u2', 'B', 2]];
        r.run(1200);
        const v1 = r.videos.get('u1') as VsVideo, v2 = r.videos.get('u2') as VsVideo;
        const before = [v1.volume, v2.volume];
        r.own = ownOf(2, 'u1', 'u2');
        const s1: number[] = [], s2: number[] = [];
        r.run(1000, () => { s1.push(v1.volume); s2.push(v2.volume); });
        const first = s2.findIndex((x) => x > EPS), last = s2.findIndex((x) => x >= LEVEL - EPS);
        const rampMs = (last - first + 1) * 16;
        check('video skins: a Multibox switch fades the new player\'s video in and the left one\'s out over RAMP ms (it was one step), monotonic, ending at the level and 0',
            Math.abs((before[0] as number) - LEVEL) < EPS && before[1] === 0 && mono(s1, false) && mono(s2, true) &&
            between(s1) >= 10 && between(s2) >= 10 && maxStep(s1, LEVEL) <= STEP && maxStep(s2, 0) <= STEP &&
            Math.abs((s2[s2.length - 1] as number) - LEVEL) < EPS && s1[s1.length - 1] === 0 &&
            rampMs >= r.reg.RAMP - 32 && rampMs <= r.reg.RAMP + 32 && r.maxFrames() <= 1,
            JSON.stringify({ before, rampMs, b1: between(s1), b2: between(s2), step1: maxStep(s1, LEVEL), step2: maxStep(s2, 0), frames: r.maxFrames() }));

        /* back to P1, and to P2 again in the middle of that ramp: from where it is, one ramp, no frame requests piled up */
        r.own = ownOf(1, 'u1', 'u2');
        r.reg.tick();
        const m1: number[] = [], m2: number[] = [];
        r.run(144, () => { m1.push(v1.volume); m2.push(v2.volume); });
        const at = [v1.volume, v2.volume];
        r.own = ownOf(2, 'u1', 'u2');
        r.reg.tick();
        const t1: number[] = [], t2: number[] = [];
        r.run(700, () => { t1.push(v1.volume); t2.push(v2.volume); });
        check('video skins: a switch back during a ramp turns from the current volume (no jump), ends at the new target, one frame request at a time',
            (at[0] as number) > 0.2 && (at[0] as number) < 0.6 && (at[1] as number) > 0.2 && (at[1] as number) < 0.6 &&
            mono(m1, true) && mono(m2, false) && mono(t1, false) && mono(t2, true) &&
            maxStep(t1, at[0] as number) <= STEP && maxStep(t2, at[1] as number) <= STEP &&
            t1[t1.length - 1] === 0 && Math.abs((t2[t2.length - 1] as number) - LEVEL) < EPS && r.maxFrames() <= 1,
            JSON.stringify({ at, step1: maxStep(t1, at[0] as number), step2: maxStep(t2, at[1] as number), frames: r.maxFrames() }));
    }
    /* #265 MED-VID-SLOT-LIFE: the controlled P2 is replaced in its slot by a unit that has not drawn yet. With the same skin
     * its sound has the grace a death of the same unit has (the last draw of that slot, at most PAUSE_IDLE 3 s), then it
     * fades; with another skin it fades at the next tick. Nothing is inherited past that bound */
    {
        const graceOf = (newSkin: string): { at500: number; at1000: number; at4000: number } => {
            const r = vsRig({ syncPlay: true });
            r.own = ownOf(2, 'u1', 'u2');
            r.draws = [['u1', 'A', 1], ['u2', 'B', 2]];
            r.run(1200);
            r.own = ownOf(2, 'u1', newSkin);
            r.draws = [['u1', 'A', 1]];
            const v2 = r.videos.get('u2') as VsVideo;
            r.run(500);
            const at500 = v2.volume;
            r.run(500);
            const at1000 = v2.volume;
            r.run(3000);
            return { at500, at1000, at4000: v2.volume };
        };
        const same = graceOf('u2'), other = graceOf('u3');
        check('#265 MED-VID-SLOT-LIFE video skins: a controlled slot taken by a new unit with the same skin keeps its sound only for the last draw\'s grace (3 s, as a death of the same unit), then silent; with another skin silent at once',
            Math.abs(same.at500 - LEVEL) < EPS && Math.abs(same.at1000 - LEVEL) < EPS && same.at4000 === 0 && other.at500 < LEVEL && other.at1000 === 0 && other.at4000 === 0, JSON.stringify({ same, other }));
    }
    /* muted (master 0): a switch makes nothing audible, the playing one goes to 0; a hidden tab: no frames, the volume set at the tick */
    {
        let muted = false;
        const r = vsRig({ master: () => (muted ? 0 : 1) });
        r.own = ownOf(1, 'u1', 'u2');
        r.draws = [['u1', 'A', 1], ['u2', 'B', 2]];
        r.run(1200);
        const v1 = r.videos.get('u1') as VsVideo, v2 = r.videos.get('u2') as VsVideo;
        muted = true;
        r.own = ownOf(2, 'u1', 'u2');
        const s1: number[] = [];
        let loud = 0;
        r.run(1000, () => { s1.push(v1.volume); if (v2.volume > 0) loud++; });
        let hidden = false;
        const h = vsRig({ hidden: () => hidden });
        h.own = ownOf(1, 'u1', 'u2');
        h.draws = [['u1', 'A', 1], ['u2', 'B', 2]];
        h.run(1200);
        hidden = true;
        const asked = h.framesAsked();
        h.own = ownOf(2, 'u1', 'u2');
        h.reg.tick();
        const hv = [(h.videos.get('u1') as VsVideo).volume, (h.videos.get('u2') as VsVideo).volume];
        check('video skins: with the master volume muted a switch makes nothing audible and the old video ramps to 0; in a hidden tab the volume is set at the tick, no frame asked',
            loud === 0 && v2.vols.every((x) => x === 0) && mono(s1, false) && s1[s1.length - 1] === 0 &&
            hv[0] === 0 && Math.abs((hv[1] as number) - LEVEL) < EPS && h.framesAsked() === asked,
            JSON.stringify({ loud, hv, asked, after: h.framesAsked() }));
    }
    /* the controlled unit P2 (a top-5 player) is closed in view: its leftover cells are drawn 200 ms more as nobody's */
    {
        const r = vsRig({ top5: [{ nick: 'B', mass: 30000 }] });
        r.own = ownOf(2, 'u1', 'u2');
        r.draws = [['u1', 'A', 1], ['u2', 'B', 2]];
        r.run(1200);
        const v1 = r.videos.get('u1') as VsVideo, v2 = r.videos.get('u2') as VsVideo;
        const before = v2.volume;
        const closedAt = r.clock.now;
        r.own = ownOf(1, 'u1', 'u2', false);
        r.draws = [['u1', 'A', 1], ['u2', 'B', 0]];
        const s2: number[] = [];
        r.run(200, () => { s2.push(v2.volume); });
        r.draws = [['u1', 'A', 1]];
        r.run(1800, () => { s2.push(v2.volume); });
        const fr = r.freed.find((f) => f.url === 'u2');
        check('video skins: a closed unit\'s video in view fades out over RAMP, then is paused and freed once its cells are gone (src emptied, element and state released, no frame left); P1\'s fades in',
            Math.abs(before - LEVEL) < EPS && mono(s2, false) && between(s2) >= 10 && maxStep(s2, before) <= STEP && s2[s2.length - 1] === 0 &&
            !!fr && fr.at - closedAt <= 1500 && v2.pauses === 1 && v2.volAtPause === 0 && fr.at >= v2.pausedAt &&
            v2.src === '' && v2.loads >= 1 && r.reg.state('u2') === undefined && r.reg.size() === 1 && r.made.get('u2') === 1 &&
            Math.abs(v1.volume - LEVEL) < EPS && r.clock.frames.length === 0,
            JSON.stringify({ before, freed: fr ? fr.at - closedAt : null, paused: v2.pausedAt - closedAt, volAtPause: v2.volAtPause, b: between(s2), step: maxStep(s2, before), size: r.reg.size(), made: r.made.get('u2'), v1: v1.volume }));
    }
    /* the same video on P1 and P2: closing the controlled P2 leaves P1 (now controlled) its sound, the element plays on */
    {
        const r = vsRig({});
        r.own = ownOf(2, 'u', 'u');
        r.draws = [['u', 'A', 1], ['u', 'B', 2]];
        r.run(1200);
        const v = r.videos.get('u') as VsVideo;
        const before = v.volume;
        r.own = ownOf(1, 'u', 'u', false);
        r.draws = [['u', 'A', 1], ['u', 'B', 0]];
        let low = 1;
        r.run(200, () => { low = Math.min(low, v.volume); });
        r.draws = [['u', 'A', 1]];
        r.run(1800, () => { low = Math.min(low, v.volume); });
        const st = r.reg.state('u');
        check('video skins: closing a unit whose video another of our players still shows takes only its share: the sound is not cut, not paused, not freed',
            Math.abs(before - LEVEL) < EPS && Math.abs(low - LEVEL) < EPS && !v.paused && v.pauses === 0 && !r.freed.length && !!st && !st.closing,
            JSON.stringify({ before, low, paused: v.paused, freed: r.freed.length, closing: st && st.closing }));
    }
    /* #146 LM-COMB-MEDIA-01: P1 dies while P2 plays on (the real pauseVideos): a second later only P1's video, drawn
     * by nothing since, is paused; P2's video and one made after the death (a quick respawn) play on */
    {
        const r = vsRig({});
        r.own = ownOf(1, 'u1', 'u2');
        r.draws = [['u1', 'A', 1], ['u2', 'B', 2]];
        r.run(1200);
        const v1 = r.videos.get('u1') as VsVideo, v2 = r.videos.get('u2') as VsVideo;
        const players: Record<string, VsVideo> = { u1: v1, u2: v2 };
        const pctx = vm.createContext({
            window: { videoSkinPlayer: players }, _lmVideoSkins: r.reg, Date: { now: () => r.clock.now },
            setTimeout: (f: () => void, ms: number) => { r.clock.timers.push({ f, at: r.clock.now + ms }); return 1; }
        });
        vm.runInContext(testHelpers.needBlock(v4, 'function pauseVideos(', 'ogario.v4.js'), pctx);
        (vm.runInContext('pauseVideos', pctx) as () => void)();
        r.draws = [['u2', 'B', 2]];
        r.run(300);
        r.draws = [['u2', 'B', 2], ['u3', 'A', 1]];
        r.run(100);
        const v3 = r.videos.get('u3') as VsVideo;
        players['u3'] = v3;
        r.run(800);
        check('video skins: P1\'s death pauses a second later only its own video no longer drawn; a surviving unit\'s video and one made after the death play on (#146 LM-COMB-MEDIA-01)',
            v1.pauses === 1 && v2.pauses === 0 && !v2.paused && !!v3 && v3.pauses === 0 && !v3.paused,
            JSON.stringify({ p1: v1.pauses, p2: v2.pauses, p3: v3 && v3.pauses }));
    }
    /* #244, owner report 2026-12-14 ("I hear the music of Dying Light but see no Dying Light video skin, about
     * 7 s"): "Sound from other players' video skins when visible". Another player's (a top-5 teammate's) video
     * is heard only while it is shown: a draw with its cell's body in the viewport (shown) and a picture in the
     * element. A. drawn only off screen (a cull margin, the server's view) for 10.5 s: never audible. B. shown:
     * the level; off screen (drawn in a margin, then not at all) it fades monotonically to 0 with the existing
     * fade-out step and is paused only once silent (it was cut at 3 s mid-fade, or played on at the level); no
     * picture yet (readyState 1): nothing heard. C. shown again: the level again. D. a shared URL: the teammate
     * still shown keeps it at the level when the other leaves. E. render-frame.js: the screen cull no longer
     * keeps a top-5 teammate's off-screen cells drawn in the box grown by the server views, and _lmCellOnScreen
     * (checkVideos' shown) is true only for a body in the viewport (not a cell kept for its margins, not a
     * removed one) */
    {
        const T5 = [{ nick: 'T', mass: 30000 }, { nick: 'U', mass: 30000 }];
        /* A */
        const a = vsRig({ top5: T5, syncPlay: true });
        a.own = ownOf(1, 'u1', 'u2', false);
        a.draws = [['u1', 'A', 1, true], ['dl', 'T', 0, false]];
        let aMax = 0;
        a.run(10500, () => { aMax = Math.max(aMax, (a.videos.get('dl') as VsVideo).volume); });
        const aV = a.videos.get('dl') as VsVideo;
        /* B, C */
        const r = vsRig({ top5: T5, syncPlay: true });
        r.own = ownOf(1, 'u1', 'u2', false);
        r.draws = [['u1', 'A', 1, true], ['dl', 'T', 0, false]];
        const dl0 = (): VsVideo | undefined => r.videos.get('dl');
        r.run(16);
        (dl0() as VsVideo).readyState = 1;
        r.draws = [['u1', 'A', 1, true], ['dl', 'T', 0, true]];
        let unready = 0;
        r.run(1200, () => { unready = Math.max(unready, (dl0() as VsVideo).volume); });
        const dl = dl0() as VsVideo;
        dl.readyState = 4;
        r.run(1200);
        const onScreen = dl.volume;
        r.draws = [['u1', 'A', 1, true], ['dl', 'T', 0, false]];
        const off: number[] = [], stopAt = r.clock.now;
        r.run(2000, () => { off.push(dl.volume); });
        r.draws = [['u1', 'A', 1, true]];
        r.run(9000, () => { off.push(dl.volume); });
        const at2000 = off[Math.floor(2000 / 16)] as number;
        const fadeSteps = off.filter((x, i) => i > 0 && x < (off[i - 1] as number) - EPS).length;
        r.draws = [['u1', 'A', 1, true], ['dl', 'T', 0, true]];
        r.run(1500);
        const back = dl.volume, backPlaying = !dl.paused;
        /* D */
        const d = vsRig({ top5: T5, syncPlay: true });
        d.own = ownOf(1, 'u1', 'u2', false);
        d.draws = [['u1', 'A', 1, true], ['dl', 'T', 0, true], ['dl', 'U', 0, true]];
        d.run(1200);
        d.draws = [['u1', 'A', 1, true], ['dl', 'T', 0, true], ['dl', 'U', 0, false]];
        let dMin = 1;
        d.run(4000, () => { dMin = Math.min(dMin, (d.videos.get('dl') as VsVideo).volume); });
        /* E: cut from the built render-frame.js, a frame with the video music on and T in the top 5 */
        const rfJs = fs.readFileSync(path.join(_lmResolvePath('LMexpress'), 'engine/core/render/render-frame.js'), 'utf8').replace(/\r\n/g, '\n');
        const cullCtx = vm.createContext({
            defaultmapsettings: { videoSkins: true, videoSkinsMusic2: true, noNames: false, autoHideNames: false },
            defaultSettings: { namesScale: 1 }, application: { top5: T5, setAutoHideCellInfo: () => false },
            LM: { camMinX: -5000, camMaxX: 5000, camMinY: -5000, camMaxY: 5000 }, SpecialEffectPlayers: {}, Number, String, Set
        });
        const R = vm.runInContext('({' + testHelpers.needBlock(rfJs, '_lmCellCullFrame() {', 'render-frame.js') + ',\n' +
            testHelpers.needBlock(rfJs, '_lmCellOffScreen(cell, st, rs, mv) {', 'render-frame.js') + ',\n' +
            testHelpers.needBlock(rfJs, '_lmCellOnScreen(cell) {', 'render-frame.js') +
            ', _lmDeformCullPad() { return 0; }, _lmCullNickReach() { return 0; }, _jellyFrameId: 1, camX: 0, camY: 0, scale: 1, canvasWidth: 1000, canvasHeight: 1000 })', cullCtx) as
            { _lmCellCullFrame(): unknown; _lmCellOffScreen(c: unknown, st: unknown): boolean; _lmCellOnScreen(c: unknown): boolean };
        const mate = (x: number, removed?: boolean) => ({ x, y: 0, size: 100, targetNick: 'T', removed: !!removed, lmChatLine: () => false });
        const st = R._lmCellCullFrame();
        const culledOff = R._lmCellOffScreen(mate(3000), st), keptOn = !R._lmCellOffScreen(mate(400), st);
        /* x 700: the body (600..800) is off the screen (to 500), its 4-radii margin reaches it: drawn, not shown */
        const marginOnly = !R._lmCellOffScreen(mate(700), st) && !R._lmCellOnScreen(mate(700));
        const shownIn = R._lmCellOnScreen(mate(400)) && !R._lmCellOnScreen(mate(400, true)) && !R._lmCellOnScreen(mate(3000));
        check('video skins (#244): another player\'s video is heard only while shown on screen: drawn only off screen for 10.5 s never audible; shown at the level, then off screen it fades monotonically to 0 and is paused only once silent; no picture yet: silent; shown again: the level; a shared URL keeps the level for the one still shown; the screen cull keeps no off-screen top-5 teammate drawn and shown is the body in the viewport only (owner report 2026-12-14, Dying Light music without its skin)',
            aMax === 0 && aV.vols.every((x) => x === 0) && unready === 0 &&
            Math.abs(onScreen - LEVEL) < EPS && mono(off, false) && at2000 < LEVEL - 0.1 && fadeSteps >= 20 && off[off.length - 1] === 0 &&
            dl.pauses === 1 && dl.volAtPause === 0 && dl.pausedAt - stopAt > 3000 &&
            Math.abs(back - LEVEL) < EPS && backPlaying && Math.abs(dMin - LEVEL) < EPS &&
            culledOff && keptOn && marginOnly && shownIn,
            JSON.stringify({ aMax, unready, onScreen, at2000, fadeSteps, last: off[off.length - 1], pauses: dl.pauses, volAtPause: dl.volAtPause,
                pausedAfter: dl.pausedAt - stopAt, back, backPlaying, dMin, culledOff, keptOn, marginOnly, shownIn }));
    }
    /* #244 independent review 2026-12-14 (comment 7686378510). R244-01: only a picture the renderer really drew
     * lets another player's video be heard. The built _lmPixiVideoLayer (render-pixi-skin-gpu.js) with the built
     * _lmCellCullFrame / _lmCellOnScreen / _lmVidShownMark / _lmVidShownFlush (render-frame.js) and the built
     * registry, frame by frame for 3 s (the batch modelled: a video cell without its layer is not kept): a
     * seeking element (the layer refused), a ready one whose upload is only queued (no usable layer yet), a
     * layer whose batch then aborted, a cell scene that failed, an off-screen cell with a layer: silent; the
     * cell the batch kept with the layer: the level. Canvas2D (cell-model.js): checkVideos only prepares,
     * checkVideosShown follows the drawImage in its try (a throw skips it). R244-02: the audio viewport has no
     * cull pad (the deformation's 1000 units), takes a body near a corner as a circle, and gives false for an
     * unknown camera, a radius 0 or NaN and a position NaN; pan and zoom move it; the cull itself keeps its pad.
     * R244-03: a show older than FRESH starts nothing: shown outside the top 5, then off screen and newly in it;
     * shown with the music switch off, then off screen with it on: silent; a slow frame (no draw for 600 ms)
     * keeps the level (no fade, no rise) and on screen again it stays */
    {
        const T5 = [{ nick: 'T', mass: 30000 }];
        const rfJs = fs.readFileSync(path.join(_lmResolvePath('LMexpress'), 'engine/core/render/render-frame.js'), 'utf8').replace(/\r\n/g, '\n');
        const gpuJs = fs.readFileSync(path.join(_lmResolvePath('LMexpress'), 'engine/core/render/render-pixi-skin-gpu.js'), 'utf8').replace(/\r\n/g, '\n');
        const cmJs = fs.readFileSync(path.join(_lmResolvePath('LMexpress'), 'engine/core/world/cell-model.js'), 'utf8').replace(/\r\n/g, '\n');
        const packJs = fs.readFileSync(path.join(_lmResolvePath('LMexpress'), 'engine/core/render/render-pixi-cell-pack.js'), 'utf8').replace(/\r\n/g, '\n');
        /* R244-11: the built abort of a pack attempt, and the candidate drop it calls (when the built renderer has it) */
        const frameSrc = ['_lmCellCullFrame() {', '_lmCellOnScreen(cell) {', '_lmVidShownMark(cell, url, layer) {', '_lmVidShownFlush(ok, done) {', '_lmVidFrameDone(outcome) {']
            .concat(rfJs.indexOf('\n        _lmVidCandDrop() {') >= 0 ? ['_lmVidCandDrop() {'] : [])
            .map((h) => testHelpers.needBlock(rfJs, h, 'render-frame.js'))
            .concat([testHelpers.needBlock(packJs, '_lmAbortCellBatch(cellsArray, prefix) {', 'render-pixi-cell-pack.js')]).join(',\n');
        const layerSrc = testHelpers.needBlock(gpuJs, '_lmPixiVideoLayer(url, cell, forJelly) {', 'render-pixi-skin-gpu.js');
        const skinUploadJs = fs.readFileSync(path.join(_lmResolvePath('LMexpress'), 'engine/core/render/render-pixi-skin-upload.js'), 'utf8').replace(/\r\n/g, '\n');
        const skinQueueRoom = testHelpers.needBlock(skinUploadJs, '_lmSkinQueueRoom(own, video) {', 'render-pixi-skin-upload.js');
        type Rnd = { _jellyFrameId: number; camX: number; camY: number; scale: number; pad: number; P: { videoLayers?: WeakMap<object, Record<string, unknown>> };
            glSkinArray: unknown; _lmPixiVideoLayer(url: string, cell: unknown, forJelly: boolean): number; _lmVidShownFlush(ok: boolean, done?: boolean): void; _lmVidFrameDone(o: string): void;
            _lmVidShownMark(cell: unknown, url: string, layer: number): number; _lmVidCand?: { cells: unknown[] };
            _lmAbortCellBatch(cells: unknown[], prefix?: number): number;
            _lmCellOnScreen(c: unknown): boolean; _lmCellCullFrame(): { on: boolean; minX: number; maxX: number } };
        /* log: the confirmations (checkVideosShown) the flush made; a cell's slot is its lmMultiboxRingPlayer (0: none of ours) */
        const renderer = (r: ReturnType<typeof vsRig> | null, log?: Array<[string, string]>): Rnd => {
            const ctx = vm.createContext({
                window: { legendmod: { gameMode: ':ffa' }, videoSkinPlayer: new Proxy({}, { get: (_t, k) => r ? r.videos.get(String(k)) : undefined }) },
                defaultmapsettings: { videoSkins: true, jellyPhisycs: false, cellPhysicsMode: '', videoDestorted: false, noNames: true, autoHideNames: false },
                defaultSettings: { namesScale: 1 }, application: { setAutoHideCellInfo: () => false },
                checkVideos: (u: string, n: string, s: number) => { if (r) r.reg.draw(u, n, s); },
                checkVideosShown: (u: string, n: string, s: number, g?: boolean) => { if (log) log.push([u, n]); if (r) r.reg.presented(u, n, s, g); },
                _lmVideoSkins: { frame: (route: number) => { if (r) r.reg.frame(route); }, eligible: (n: string) => (r ? r.reg.eligible(n) : false),
                    /* R244-09 / R244-10: passed on only when the built registry has them */
                    eligibleCount: () => (r && r.reg.eligibleCount ? r.reg.eligibleCount() : 0), streamed: (u: string) => !!(r && r.reg.streamed && r.reg.streamed(u)) },
                lmMultiboxRingPlayer: (c: { slot?: number }) => c.slot || 0, lmClockMs: () => (r ? r.clock.now : 0), WeakMap, Number, Math, Float64Array
            });
            return vm.runInContext('({' + frameSrc + ',\n' + layerSrc + ',\n' + skinQueueRoom + ',\n' +
                '_lmDeformCullPad() { return this.pad; }, _lmPixiVideoCan() { return true; }, get _lmPixi() { return this.P; }, P: {}, pad: 0,' +
                '_lmGpuListDrop() { }, _lmJCandDrop() { }, _glJellyIdxCells: 0,' +
                '_lmSkinLayerOwned() { return true; }, _lmSkinLayerUsed() { }, _lmPixiVideoQuality() { return null; }, _lmScheduleSkinUploads() { },' +
                'glSkinTexSize: 512, dpr: 1, _lmGlGen: 0, glSkinArray: {}, _glSkinFrame: 1, _jellyFrameId: 1, camX: 0, camY: 0, scale: 1, canvasWidth: 1000, canvasHeight: 1000 })', ctx) as Rnd;
        };
        type Route = { max: number; last: number; layers: number[] };
        /* kind: 'seeking' | 'queued' | 'aborted' | 'failed' | 'offscreen' | 'kept' */
        const route = (kind: string): Route => {
            const r = vsRig({ top5: T5, syncPlay: true });
            r.own = ownOf(1, 'u1', 'u2', false);
            r.reg.draw('dl', 'T', 0);
            const v = r.videos.get('dl') as VsVideo & { seeking?: boolean; videoHeight?: number; currentSrc?: string; currentTime?: number };
            v.videoWidth = 100; v.videoHeight = 100; v.currentSrc = 'dl'; v.currentTime = 1; v.seeking = kind === 'seeking';
            const R = renderer(r);
            if (kind !== 'queued' && kind !== 'seeking') {
                /* a layer uploaded already (valid, owned, this picture): the batch asks for it */
                const M = new WeakMap<object, Record<string, unknown>>();
                M.set(v, { gen: 0, arr: R.glSkinArray, url: 'dl', layer: 3, valid: true, pending: null, retryAt: 0, failSrc: '', failCover: false,
                    src: 'dl', w: 100, h: 100, cover: false, clock: null, clockEpoch: 0, frameKind: 'time', stamp: 1, uploadedAt: 0, quality: null, qFrame: -1, qSeen: null });
                R.P.videoLayers = M;
            }
            const cell: Record<string, unknown> = { x: kind === 'offscreen' ? 700 : 0, y: 0, size: 100, targetNick: 'T', removed: false };
            let max = 0;
            const layers: number[] = [];
            for (let t = 0; t < 3000; t += 16) {
                R._jellyFrameId++;
                cell['_webglRendered'] = false;
                const layer = R._lmPixiVideoLayer('dl', cell, false);
                if (layers.indexOf(layer) < 0) layers.push(layer);
                /* the batch: a video cell without its layer goes to Canvas2D or aborts; 'aborted' resets every flag */
                cell['_webglRendered'] = layer >= 0 && kind !== 'aborted';
                R._lmVidShownFlush(kind !== 'failed');
                R._lmVidFrameDone('submitted');
                advanceClock(r.clock, 16);
                max = Math.max(max, v.volume);
            }
            return { max, last: v.volume, layers };
        };
        const routes: Record<string, Route> = {};
        for (const k of ['seeking', 'queued', 'aborted', 'failed', 'offscreen', 'kept']) routes[k] = route(k);
        const rt = (k: string): Route => routes[k] as Route;
        const r01 = ['seeking', 'queued', 'aborted', 'failed', 'offscreen'].every((k) => rt(k).max === 0) &&
            rt('seeking').layers.join() === '-1' && rt('queued').layers.join() === '-1' && rt('aborted').layers.join() === '3' &&
            Math.abs(rt('kept').last - LEVEL) < EPS;
        /* Canvas2D: prepare first (three arguments), the show after the drawImage inside its try */
        const c2dAt = cmJs.indexOf('checkVideos(node2, this.targetNick, vidSlot);');
        const c2d = c2dAt < 0 ? '' : cmJs.slice(c2dAt, cmJs.indexOf("console.error('[OGARIO VIDEO DRAW EXCEPTION]'", c2dAt));
        const c2dOk = c2d.length > 0 && c2d.indexOf('style.drawImage(vidElement') > 0 &&
            c2d.indexOf('checkVideosShown(node2, this.targetNick, vidSlot)') > c2d.indexOf('style.drawImage(vidElement') &&
            c2d.indexOf('catch (eVidDraw)') > c2d.indexOf('checkVideosShown(') && /!this\.removed && typeof checkVideosShown === 'function'/.test(c2d) &&
            /drawRender\._lmCellOnScreen\(this\)\)\s*\{\s*checkVideosShown/.test(c2d) && !/checkVideos\([^;]*_lmCellOnScreen/.test(cmJs) &&
            !/checkVideos\([^;]*_lmCellOnScreen/.test(gpuJs);
        /* R244-02 */
        const G = renderer(null);
        const at = (x: number, y: number, size: number): boolean => G._lmCellOnScreen({ x, y, size, removed: false });
        const geo: Record<string, boolean> = {};
        G.pad = 1000; G._jellyFrameId++;
        const padSt = G._lmCellCullFrame();
        geo['padNotHeard'] = !at(1200, 0, 100) && padSt.minX === -1500;
        G.pad = 0; G._jellyFrameId++;
        geo['corner'] = !at(590, 590, 100) && at(560, 560, 100) && at(590, 0, 100) && !at(601, 0, 100);
        geo['badSize'] = !at(0, 0, 0) && !at(0, 0, NaN) && !at(NaN, 0, 100) && !at(0, 0, Infinity);
        G.camX = 2000;
        geo['pan'] = at(2400, 0, 100) && !at(400, 0, 100);
        G.camX = 0; G.scale = 2;
        geo['zoom'] = !at(400, 0, 100) && at(330, 0, 100);
        G.scale = 1; G.camX = NaN;
        geo['unknownCamera'] = !at(0, 0, 100) && !at(9000, 0, 100);
        const r02 = Object.keys(geo).every((k) => geo[k]);
        /* R244-03 */
        const t5: Array<{ nick: string; mass: number }> = [];
        const f1 = vsRig({ top5: t5, syncPlay: true });
        f1.own = ownOf(1, 'u1', 'u2', false);
        f1.draws = [['u1', 'A', 1, true], ['dl', 'T', 0, true]];
        f1.run(600);
        const f1Before = (f1.videos.get('dl') as VsVideo).volume;
        f1.draws = [['u1', 'A', 1, true], ['dl', 'T', 0, false]];
        t5.push({ nick: 'T', mass: 30000 });
        let f1Max = 0;
        f1.run(3000, () => { f1Max = Math.max(f1Max, (f1.videos.get('dl') as VsVideo).volume); });
        let music = false;
        const f2 = vsRig({ top5: T5, syncPlay: true, music2: () => music });
        f2.own = ownOf(1, 'u1', 'u2', false);
        f2.draws = [['u1', 'A', 1, true], ['dl', 'T', 0, true]];
        f2.run(600);
        f2.draws = [['u1', 'A', 1, true], ['dl', 'T', 0, false]];
        music = true;
        let f2Max = 0;
        f2.run(3000, () => { f2Max = Math.max(f2Max, (f2.videos.get('dl') as VsVideo).volume); });
        const f3 = vsRig({ top5: T5, syncPlay: true });
        f3.own = ownOf(1, 'u1', 'u2', false);
        f3.draws = [['u1', 'A', 1, true], ['dl', 'T', 0, true]];
        f3.run(1500);
        const f3v = f3.videos.get('dl') as VsVideo, f3Level = f3v.volume;
        f3.draws = [['u1', 'A', 1, true]];
        let f3Min = 1, f3Max = 0;
        f3.run(600, () => { f3Min = Math.min(f3Min, f3v.volume); f3Max = Math.max(f3Max, f3v.volume); });
        f3.draws = [['u1', 'A', 1, true], ['dl', 'T', 0, true]];
        f3.run(1000, () => { f3Min = Math.min(f3Min, f3v.volume); });
        const r03 = f1Before === 0 && f1Max === 0 && f2Max === 0 && Math.abs(f3Level - LEVEL) < EPS && Math.abs(f3Min - LEVEL) < EPS && f3Max <= LEVEL + EPS;
        check('video skins (#244 review R244-01..03): heard only after the renderer drew the picture on screen (seeking, queued upload, aborted batch, failed scene, off screen: silent; the kept PixiJS cell and the Canvas2D drawImage: heard), the audio viewport has no cull pad, tests a circle, and is false for an unknown camera or a bad radius / position, and a show older than FRESH starts nothing (top 5 or music switch after leaving) while a slow frame keeps the level',
            r01 && c2dOk && r02 && r03,
            JSON.stringify({ routes, c2dOk, geo, f1Before, f1Max, f2Max, f3Level, f3Min, f3Max }));
        /* #244 follow-up review 2026-12-14 (comment 7696480843). R244-04: only a show in the last frame the renderer
         * completed starts or raises another player's sound. T shown while not in the top 5 (or with the music switch
         * off), then drawn off screen only, and the change comes 0, 96 or 240 ms after it left; the leave moved over a
         * whole tick in 16 ms steps (32 phases), so the show's age at the next tick runs from under 16 ms to past FRESH:
         * silent every time; staying on screen with the same change: the level. A shared URL: U (top 5) stays shown and
         * keeps the level when T leaves and enters the top 5 (no rise above it); both gone: a monotonic fade to 0, no
         * restart. Frames that stall (none completed) keep the level for SEEN, rise nothing, then fade; frames again
         * with T shown: the level. R244-05: the built _lmVidShownMark / _lmVidShownFlush take one candidate per URL
         * and nick and only a cell given a layer: 64 split cells of one player and the eligible T, 64 other players
         * nobody can hear and T, 64 cells of our own players (slots 1..6) and T: T is confirmed every time; a
         * refused layer (-1) is no candidate and the layer is returned as it was; 200 players: at most 64 */
        const LEAVE_AFTER = [0, 96, 240];
        let r04Max = 0, r04Runs = 0;
        const stayed: Record<string, number> = {};
        for (const change of ['top5', 'music']) {
            for (const after of LEAVE_AFTER) {
                for (let k = 0; k < 32; k++) {
                    const t5: Array<{ nick: string; mass: number }> = change === 'top5' ? [] : [{ nick: 'T', mass: 30000 }];
                    let music = change !== 'music';
                    const r = vsRig({ top5: t5, syncPlay: true, music2: () => music });
                    r.own = ownOf(1, 'u1', 'u2', false);
                    r.draws = [['u1', 'A', 1, true], ['dl', 'T', 0, true]];
                    r.run(600 + 16 * k);
                    const v = r.videos.get('dl') as VsVideo;
                    let max = v.volume;
                    r.draws = [['u1', 'A', 1, true], ['dl', 'T', 0, false]];
                    r.run(after, () => { max = Math.max(max, v.volume); });
                    if (change === 'top5') t5.push({ nick: 'T', mass: 30000 }); else music = true;
                    r.run(3000, () => { max = Math.max(max, v.volume); });
                    r04Max = Math.max(r04Max, max);
                    r04Runs++;
                }
            }
            /* the control: on screen all the time, the same change: it starts */
            const t5c: Array<{ nick: string; mass: number }> = change === 'top5' ? [] : [{ nick: 'T', mass: 30000 }];
            let musicC = change !== 'music';
            const c = vsRig({ top5: t5c, syncPlay: true, music2: () => musicC });
            c.own = ownOf(1, 'u1', 'u2', false);
            c.draws = [['u1', 'A', 1, true], ['dl', 'T', 0, true]];
            c.run(600);
            if (change === 'top5') t5c.push({ nick: 'T', mass: 30000 }); else musicC = true;
            c.run(1500);
            stayed[change] = (c.videos.get('dl') as VsVideo).volume;
        }
        const t5s: Array<{ nick: string; mass: number }> = [{ nick: 'U', mass: 30000 }];
        const sh = vsRig({ top5: t5s, syncPlay: true });
        sh.own = ownOf(1, 'u1', 'u2', false);
        sh.draws = [['u1', 'A', 1, true], ['dl', 'U', 0, true], ['dl', 'T', 0, true]];
        sh.run(1500);
        const shv = sh.videos.get('dl') as VsVideo, shLevel = shv.volume;
        sh.draws = [['u1', 'A', 1, true], ['dl', 'U', 0, true], ['dl', 'T', 0, false]];
        t5s.push({ nick: 'T', mass: 30000 });
        let shMin = 1, shMax = 0;
        sh.run(1500, () => { shMin = Math.min(shMin, shv.volume); shMax = Math.max(shMax, shv.volume); });
        sh.draws = [['u1', 'A', 1, true], ['dl', 'U', 0, false], ['dl', 'T', 0, false]];
        const shOff: number[] = [];
        sh.run(8000, () => { shOff.push(shv.volume); });
        const sharedOk = Math.abs(shLevel - LEVEL) < EPS && Math.abs(shMin - LEVEL) < EPS && shMax <= LEVEL + EPS && mono(shOff, false) && shOff[shOff.length - 1] === 0;
        const sl = vsRig({ top5: [{ nick: 'T', mass: 30000 }], syncPlay: true });
        sl.own = ownOf(1, 'u1', 'u2', false);
        sl.draws = [['u1', 'A', 1, true], ['dl', 'T', 0, true]];
        sl.run(1500);
        const slv = sl.videos.get('dl') as VsVideo, slLevel = slv.volume;
        sl.frames = false;
        sl.draws = [['u1', 'A', 1, true]];
        let slMin = 1, slMax = 0;
        sl.run(600, () => { slMin = Math.min(slMin, slv.volume); slMax = Math.max(slMax, slv.volume); });
        const slFade: number[] = [];
        sl.run(3000, () => { slFade.push(slv.volume); });
        sl.frames = true;
        sl.draws = [['u1', 'A', 1, true], ['dl', 'T', 0, true]];
        sl.run(1500);
        const stallOk = Math.abs(slLevel - LEVEL) < EPS && Math.abs(slMin - LEVEL) < EPS && slMax <= LEVEL + EPS && mono(slFade, false) &&
            (slFade[slFade.length - 1] as number) < LEVEL - 0.1 && Math.abs(slv.volume - LEVEL) < EPS;
        const r04 = r04Runs === 192 && r04Max === 0 && Math.abs((stayed['top5'] as number) - LEVEL) < EPS && Math.abs((stayed['music'] as number) - LEVEL) < EPS &&
            sharedOk && stallOk;
        /* R244-05 */
        const log: Array<[string, string]> = [];
        const er = vsRig({ top5: T5, syncPlay: true });
        er.own = ownOf(1, 'u1', 'u2', false);
        er.reg.draw('dl', 'T', 0);
        /* a tick: the registry has decided once (its top 5 and music switch: eligible) */
        advanceClock(er.clock, 520);
        const ER = renderer(er, log);
        const cellOf = (nick: string, slot = 0): Record<string, unknown> => ({ x: 0, y: 0, size: 100, targetNick: nick, removed: false, _webglRendered: true, slot });
        const frameOf = (marks: Array<[Record<string, unknown>, string, number]>): { cand: number; log: string[]; ret: number[] } => {
            ER._jellyFrameId++;
            const ret = marks.map((m) => ER._lmVidShownMark(m[0], m[1], m[2]));
            const cand = ER._lmVidCand ? ER._lmVidCand.cells.length : 0;
            log.length = 0;
            ER._lmVidShownFlush(true);
            ER._lmVidFrameDone('submitted');
            return { cand, log: log.map((x) => x[0] + '/' + x[1]), ret };
        };
        const T = (): [Record<string, unknown>, string, number] => [cellOf('T'), 'dl', 3];
        const split = frameOf([...Array.from({ length: 64 }, (): [Record<string, unknown>, string, number] => [cellOf('S'), 'su', 2]), T()]);
        const others = frameOf([...Array.from({ length: 64 }, (_x, i): [Record<string, unknown>, string, number] => [cellOf('N' + i), 'x' + i, 4]), T()]);
        const ours = frameOf([...Array.from({ length: 64 }, (_x, i): [Record<string, unknown>, string, number] => [cellOf('A', 1 + (i % 6)), 'u1', 1]), T()]);
        const refused = frameOf([[cellOf('T'), 'dl', -1]]);
        const many = frameOf(Array.from({ length: 200 }, (_x, i): [Record<string, unknown>, string, number] => [cellOf('M' + i), 'm' + i, 5]));
        const r05 = er.reg.eligible('T') && !er.reg.eligible('S') &&
            split.cand === 2 && split.log.join() === 'su/S,dl/T' && split.ret.every((x, i) => x === (i < 64 ? 2 : 3)) &&
            others.cand === 64 && others.log.indexOf('dl/T') >= 0 && others.log.length === 64 &&
            ours.cand === 1 && ours.log.join() === 'dl/T' &&
            refused.cand === 0 && refused.log.length === 0 && refused.ret[0] === -1 &&
            many.cand === 64 && many.log.length === 64;
        check('video skins (#244 follow-up R244-04/05): a show only in an earlier frame starts nothing (top 5 or music switch changed 0 to 240 ms after leaving, 32 tick phases: silent; on screen: the level), a shared URL keeps the level of the one still shown and then fades without restart, stalled frames keep the level for SEEN and rise nothing; the confirmations take one candidate per URL and nick, only cells given a layer and none of our own players, and favour an eligible player when full (64 split cells, 64 other players, 64 own cells: T confirmed; 200 players: at most 64)',
            r04 && r05,
            JSON.stringify({ r04Runs, r04Max, stayed, shLevel, shMin, shMax, shLast: shOff[shOff.length - 1], slLevel, slMin, slMax, slLast: slFade[slFade.length - 1], slBack: slv.volume,
                split: { cand: split.cand, log: split.log }, others: { cand: others.cand, n: others.log.length, t: others.log.indexOf('dl/T') }, ours: ours.log, refused, many: { cand: many.cand, n: many.log.length } }));
        /* #255 R16 (review 7747996565): a teammate row's first player (the record's) is unnamed in _lmSlots; the row's own
         * nick still hears that player, as for a row without players, unless a named player of the row has that nick */
        {
            const rows16: VsRow[] = [{ nick: 'Owner', mass: 1000, _lmSlots: [{ nick: '', mass: 600 }, { nick: 'Two', mass: 400 }] },
                { nick: 'Mate', mass: 900, _lmSlots: [{ nick: '', mass: 400 }, { nick: 'Mate', mass: 500 }] }];
            const v16 = vsRig({ top5: rows16, syncPlay: true });
            v16.own = ownOf(1, 'u1', 'u2', false);
            v16.reg.draw('dl', 'Owner', 0);
            advanceClock(v16.clock, 520);
            const got16 = ['Owner', 'Two', 'Mate'].map((n) => v16.reg.eligible(n)).join() + '/' + (v16.reg.eligibleCount ? v16.reg.eligibleCount() : -1);
            check('video skins (#255 R16): a teammate row whose record\'s player is unnamed is heard by the row\'s nick and each named player (Owner, Two, Mate: 3 eligible nicks, none counted twice)',
                got16 === 'true,true,true/3', got16);
            /* #255 R42 (review 7751722967): the unnamed first player's mass is nobody's known mass, so the row's nick is heard at
             * the level with or without the proportional volume, whichever unit is in focus; a known mass stays proportional */
            const gain = (rows: VsRow[], nick: string, proportional: boolean): number => {
                const r = vsRig({ top5: rows, syncPlay: true, proportional });
                r.own = ownOf(1, 'u1', 'u2', false);
                r.draws = [['dl', nick, 0, true]];
                r.run(5000);
                return (r.videos.get('dl') as VsVideo).volume;
            };
            const KNOWN = LEVEL * Math.sqrt(100 / 2.4) * 0.01;
            const g42 = {
                p1Head: gain([{ nick: 'Owner', mass: 24100, _lmSlots: [{ nick: '', mass: 24000 }, { nick: 'Owner', mass: 100 }] }], 'Owner', true),
                p2Head: gain([{ nick: 'Owner', mass: 24100, _lmSlots: [{ nick: '', mass: 100 }, { nick: 'Owner', mass: 24000 }] }], 'Owner', true),
                deadP1: gain([{ nick: 'Owner', mass: 900, _lmSlots: [{ nick: '', mass: 400 }, { nick: 'Three', mass: 500 }] }], 'Owner', true),
                plain: gain([{ nick: 'Owner', mass: 900, _lmSlots: [{ nick: '', mass: 400 }, { nick: 'Three', mass: 500 }] }], 'Owner', false),
                named: gain([{ nick: 'Owner', mass: 24100, _lmSlots: [{ nick: '', mass: 24000 }, { nick: 'Two', mass: 100 }] }], 'Two', true),
                single: gain([{ nick: 'Owner', mass: 100 }], 'Owner', true),
                /* #255 R43 (review 7753628430): an external row of unknown mass (placeholder 1, _lmMassUnknown) is heard at
                 * the level, also beside a known row of that nick; a real mass 1 stays proportional */
                extUnknown: gain([{ nick: 'Owner', mass: 1, _lmMassUnknown: true }], 'Owner', true),
                extUnknownSame: gain([{ nick: 'Owner', mass: 100 }, { nick: 'Owner', mass: 1, _lmMassUnknown: true }], 'Owner', true),
                realOne: gain([{ nick: 'Owner', mass: 1 }], 'Owner', true),
                /* #255 R45 (review 7754735203): a Multibox owner's row whose blocks were all lost (R44: his record's player
                 * alone, _lmAggExact false) is heard at the level, beside a named known player too; a plain row stays proportional */
                lostBlocks: gain([{ nick: 'Owner', mass: 100, _lmAggExact: false }], 'Owner', true),
                lostNamed: gain([{ nick: 'Owner', mass: 100, _lmAggExact: false }, { nick: 'Two', mass: 100 }], 'Two', true)
            };
            const near42 = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;
            check('video skins (#255 R42): an unnamed first player\'s mass is never the row nick\'s (same-nick units in either focus and a dead P1: the level, proportional on or off); a named or single player\'s known mass stays proportional',
                near42(g42.p1Head, LEVEL) && near42(g42.p2Head, LEVEL) && near42(g42.deadP1, LEVEL) && near42(g42.plain, LEVEL) && near42(g42.named, KNOWN) && near42(g42.single, KNOWN),
                JSON.stringify(g42));
            check('video skins (#255 R43): an external row of unknown mass (_lmMassUnknown, placeholder mass 1) is heard at the level, alone or beside a known row of that nick; a real mass 1 stays proportional',
                near42(g42.extUnknown, LEVEL) && near42(g42.extUnknownSame, LEVEL) && near42(g42.realOne, LEVEL * Math.sqrt(1 / 2.4) * 0.01),
                JSON.stringify(g42));
            check('video skins (#255 R45): a Multibox owner\'s row whose blocks were all lost (not exact) is heard at the level, not by his record player\'s mass; another named known player and a plain row stay proportional',
                near42(g42.lostBlocks, LEVEL) && near42(g42.lostNamed, KNOWN) && near42(g42.single, KNOWN), JSON.stringify(g42));
        }
        /* #244 review 7711133004 / 7715920762. R244-09: 64 eligible contributors (each nick its own, #255: two teammate
         * rows of 33 players each, one row without a nick of its own) left a 65th eligible one unconfirmed; R244-10: a
         * muted camera stream took one of the 64. The built registry and _lmVidShownMark / _lmVidShownFlush /
         * _lmVidFrameDone for 3.5 s of submitted frames, the cells all on screen and kept by the batch: the target T
         * (its own URL, the others share one) reaches the level with 64 and 65 contributors, first or last, and behind
         * one camera; the camera stays muted at 0 and is never confirmed; a retired camera whose player falls back to
         * an ordinary video is heard; failed frames hear nothing; an ineligible player adds nothing once 64 are full */
        {
            const slotsOf = (from: number, to: number): Array<{ nick: string; mass: number }> => Array.from({ length: to - from }, (_x, i) => ({ nick: 'P' + (from + i), mass: 24000 }));
            type Dense = { target: number; cand: number; logT: boolean; camLog: boolean; camVol: number; camMuted: boolean; markMs: number; frames: number };
            const dense = (c: { n: number; first?: boolean; cam?: boolean; extra?: string; outcome?: string; retire?: boolean }): Dense => {
                /* rows of 33 players (P0..P65 and T): one row with an empty nick (#255: its players still count) */
                const all = slotsOf(0, 65).concat([{ nick: 'T', mass: 24000 }, { nick: 'C', mass: 24000 }]);
                const rows: VsRow[] = [{ nick: '', mass: 0, _lmSlots: all.slice(0, 33) }, { nick: 'Owner2', mass: 0, _lmSlots: all.slice(33) }];
                let retired = false;
                const r = vsRig({ top5: rows, syncPlay: true, stream: (u) => u.indexOf('cam:') === 0, retired: (u) => retired && u.indexOf('cam:') === 0 });
                r.own = ownOf(1, 'u1', 'u2', false);
                const lg: Array<[string, string]> = [];
                const R = renderer(r, lg);
                const marks: Array<[Record<string, unknown>, string]> = [];
                const cell = (nick: string): Record<string, unknown> => ({ x: 0, y: 0, size: 100, targetNick: nick, removed: false, slot: 0 });
                /* the contributors before T share one URL ('sh'); T has its own ('dl'); the camera C its stream key */
                for (let i = 0; i < c.n - 1; i++) marks.push([cell('P' + i), 'sh']);
                if (c.first) marks.unshift([cell('T'), 'dl']); else marks.push([cell('T'), 'dl']);
                if (c.cam) marks.unshift([cell('C'), 'cam:C']);
                if (c.extra) marks.push([cell(c.extra), 'xx']);
                const out: Dense = { target: 0, cand: 0, logT: false, camLog: false, camVol: 0, camMuted: false, markMs: 0, frames: 0 };
                for (let t = 0; t < 3500; t += 16) {
                    /* R244-10 / CAM-R09: halfway the camera's stream ends; its player falls back to an ordinary video */
                    if (c.retire && t >= 1750 && !retired) { retired = true; (marks[0] as [Record<string, unknown>, string])[1] = 'cv'; }
                    R._jellyFrameId++;
                    lg.length = 0;
                    const t0 = process.hrtime.bigint();
                    for (const m of marks) {
                        r.reg.draw(m[1], m[0]['targetNick'] as string, 0);
                        m[0]['_webglRendered'] = true;
                        R._lmVidShownMark(m[0], m[1], 3);
                    }
                    out.markMs += Number(process.hrtime.bigint() - t0) / 1e6;
                    out.frames++;
                    out.cand = Math.max(out.cand, R._lmVidCand ? R._lmVidCand.cells.length : 0);
                    R._lmVidShownFlush(true);
                    if (lg.some((x) => x[0] === 'dl' && x[1] === 'T')) out.logT = true;
                    if (lg.some((x) => x[0].indexOf('cam:') === 0)) out.camLog = true;
                    R._lmVidFrameDone(c.outcome || 'submitted');
                    advanceClock(r.clock, 16);
                }
                out.target = (r.videos.get(c.retire ? 'cv' : 'dl') as VsVideo).volume;
                const cv = r.videos.get('cam:C') as (VsVideo & { muted?: boolean }) | undefined;
                out.camVol = cv ? cv.volume : 0;
                out.camMuted = !!(cv && cv.muted);
                return out;
            };
            const d64 = dense({ n: 64 }), d65 = dense({ n: 65 }), d65f = dense({ n: 65, first: true }), dCam = dense({ n: 64, cam: true });
            const dRet = dense({ n: 64, cam: true, retire: true }), dFail = dense({ n: 65, outcome: 'failed' }), dX = dense({ n: 65, extra: 'Nobody' });
            const near = (x: number): boolean => Math.abs(x - LEVEL) < EPS;
            const r09 = near(d64.target) && d64.logT && near(d65.target) && d65.logT && d65.cand === 65 && near(d65f.target) &&
                dFail.target === 0 && near(dX.target) && dX.cand === 65;
            const r10 = near(dCam.target) && dCam.logT && !dCam.camLog && dCam.camVol === 0 && dCam.camMuted && dCam.cand === 64 &&
                near(dRet.target) && !dRet.camLog;
            /* the bookkeeping of the dense frame (66 marks), ms per frame: reported, not a gate */
            const perFrame = (d: Dense): number => Math.round(d.markMs / d.frames * 1000) / 1000;
            check('video skins (#244 review R244-09/R244-10): with 64 eligible contributors (#255 teammate rows of 33 players, one row without a nick) a 65th eligible player is confirmed and heard, first or last; a muted camera stream takes no confirmation (64 others + T: T heard, the camera muted at 0, never confirmed); a retired camera falling back to an ordinary video is heard; failed frames hear nothing; an ineligible player adds no candidate once 64 are full',
                r09 && r10,
                JSON.stringify({ d64, d65, d65f, dCam, dRet, dFail, dX, msPerFrame: { d65: perFrame(d65), dCam: perFrame(dCam) } }));
        }
        /* #244 review 7720657122 R244-11: a pack attempt that aborted (the built _lmAbortCellBatch: the normal pack
         * before its ordered retry, the ordered-hint re-pack, jelly or not) keeps no video candidate: T's first cell,
         * marked by the aborted attempt and not drawn by the retry (no Canvas2D show either), no longer hides T's
         * second cell (same URL and nick) that the retry draws. 3.5 s of submitted frames with the built registry,
         * admission, abort, flush and outcome. Controls: the retry drawing the first cell again; a candidate of
         * another pack (not in the aborted array, still drawn) is kept; a frame whose retry fails too hears nothing */
        {
            type Atk = { t: number; sh: number; x: number; cand: number };
            const attempt = (c: { jelly?: boolean; same?: boolean; outcome?: string; other?: boolean }): Atk => {
                const r = vsRig({ top5: [{ nick: 'T', mass: 30000 }, { nick: 'P', mass: 30000 }, { nick: 'X', mass: 30000 }], syncPlay: true });
                r.own = ownOf(1, 'u1', 'u2', false);
                const lg: Array<[string, string]> = [];
                const R = renderer(r, lg);
                const cell = (nick: string): Record<string, unknown> => ({ x: 0, y: 0, size: 100, targetNick: nick, removed: false, slot: 0 });
                const t1 = cell('T'), t2 = cell('T'), p = cell('P'), x = cell('X');
                const out: Atk = { t: 0, sh: 0, x: 0, cand: 0 };
                for (let t = 0; t < 3500; t += 16) {
                    R._jellyFrameId++;
                    lg.length = 0;
                    for (const m of [[t1, 'dl'], [t2, 'dl'], [p, 'sh'], [x, 'xv']] as Array<[Record<string, unknown>, string]>) r.reg.draw(m[1], m[0]['targetNick'] as string, 0);
                    /* another pack of the frame (not the aborted array) drew X */
                    if (c.other) { x['_webglRendered'] = true; R._lmVidShownMark(x, 'xv', 3); }
                    /* the first attempt: T's first cell given its layer, then the batch aborts */
                    t1['_webglRendered'] = true;
                    R._lmVidShownMark(t1, 'dl', 3);
                    R._lmAbortCellBatch([t1, t2, p], c.jelly ? 0 : undefined);
                    /* the retry: T's second cell (or the first again) and P drawn with their layers; the first one not */
                    const tt = c.same ? t1 : t2;
                    tt['_webglRendered'] = true;
                    R._lmVidShownMark(tt, 'dl', 3);
                    p['_webglRendered'] = true;
                    R._lmVidShownMark(p, 'sh', 3);
                    out.cand = Math.max(out.cand, R._lmVidCand ? R._lmVidCand.cells.length : 0);
                    const ok = c.outcome !== 'failed';
                    R._lmVidShownFlush(ok, ok ? undefined : false);
                    R._lmVidFrameDone(c.outcome || 'submitted');
                    advanceClock(r.clock, 16);
                }
                out.t = (r.videos.get('dl') as VsVideo).volume;
                out.sh = (r.videos.get('sh') as VsVideo).volume;
                out.x = (r.videos.get('xv') as VsVideo).volume;
                return out;
            };
            const near = (v: number): boolean => Math.abs(v - LEVEL) < EPS;
            const aNorm = attempt({}), aJelly = attempt({ jelly: true }), aSame = attempt({ same: true }), aOther = attempt({ other: true }), aFail = attempt({ outcome: 'failed' });
            check('video skins (#244 review R244-11): an aborted pack attempt keeps no video candidate: T\'s cell it marked and the retry did not draw no longer hides T\'s other cell (same URL and nick) the retry drew (normal and jelly abort): T and the shared URL at the level; the retry drawing the first cell again: one candidate per contributor; another pack\'s candidate still drawn is kept; a failed frame hears nothing',
                near(aNorm.t) && near(aNorm.sh) && aNorm.cand === 2 && near(aJelly.t) && near(aJelly.sh) && near(aSame.t) && aSame.cand === 2 &&
                near(aOther.t) && near(aOther.x) && aOther.cand === 3 && aFail.t === 0 && aFail.sh === 0,
                JSON.stringify({ aNorm, aJelly, aSame, aOther, aFail }));
        }
        /* #244 follow-up review 2026-12-14 (comment 7701329496). R244-06: a show counts only once the renderer really
         * submitted its frame. The built game loop (render-2d-overlays.js: render, its scheduler, the outcome), the built
         * _lmPixiPresent (render-pixi-init.js) on a fake PixiJS state, the built _lmVidShownMark / _lmVidShownFlush /
         * _lmVidFrameDone and the screen test (render-frame.js) and the built registry. renderFrame stands in for the scene
         * as renderFrame's own try / catch run it: T's video prepared (checkVideos), the cell a candidate the batch kept and
         * the flush (PixiJS), or the Cell paint's drawImage show (Canvas2D). For 3 s, the accepted PixiJS cell followed by
         * a present that fails (a staged upload), a context loss during the render, an ordered slot upload that fails, or a
         * scene that throws after the candidate was taken: silent; Canvas2D with PixiJS off, or lost and the frame prepared
         * for Canvas: the level; PixiJS submitted: the level; a slot failure, then submitted frames: the level; heard, then
         * every frame lost: no rise, the level kept for SEEN, then the fade (monotonic). A frame shown by Canvas2D alone
         * counts no PixiJS show (T's batch cell), only its drawImage (U) */
        const ovJs = fs.readFileSync(path.join(_lmResolvePath('LMexpress'), 'engine/core/render/render-2d-overlays.js'), 'utf8').replace(/\r\n/g, '\n');
        const piJs = fs.readFileSync(path.join(_lmResolvePath('LMexpress'), 'engine/core/render/render-pixi-init.js'), 'utf8').replace(/\r\n/g, '\n');
        const loopAt = ovJs.indexOf('        countFps() {\n'), loopEnd = ovJs.indexOf('        _lmResumeCam() {', loopAt);
        const loopSrc = loopAt < 0 || loopEnd < 0 ? '' : ovJs.slice(loopAt, loopEnd);
        const presentSrc = testHelpers.needBlock(piJs, '_lmPixiPresent() {', 'render-pixi-init.js');
        type LoopDr = Record<string, unknown> & { _lmScheduleFrame(): void; _jellyFrameId: number; _lmFrameOutcome?: string;
            _lmVidShownMark(c: unknown, u: string, l: number): number; _lmVidShownFlush(ok: boolean, done?: boolean): void };
        const loop = (): { r: ReturnType<typeof vsRig>; v: VsVideo; frames(mode: string, ms: number, each?: () => void): string[]; fails: string[] } => {
            const r = vsRig({ top5: T5, syncPlay: true });
            r.own = ownOf(1, 'u1', 'u2', false);
            r.reg.draw('dl', 'T', 0);
            const v = r.videos.get('dl') as VsVideo;
            const q: Array<(ts: number) => void> = [], fails: string[] = [];
            const cell: Record<string, unknown> = { x: 0, y: 0, size: 100, targetNick: 'T', removed: false, _webglRendered: false };
            let mode = 'ok';
            type FakeP = { frames: number; lost: boolean; lostNow: boolean; linkFail: string | null; textBadFrame: number; frameN: number; slots: boolean;
                bridge: { sprite: { visible: boolean } }; stage: object; canvas: { style: { display: string } }; renderer: { render(): void }; prepareErr?: number };
            const P: FakeP = { frames: 0, lost: false, lostNow: false, linkFail: null, textBadFrame: -1, frameN: 1, slots: true,
                bridge: { sprite: { visible: false } }, stage: {}, canvas: { style: { display: '' } },
                renderer: { render: () => { if (mode === 'loss') P.lostNow = true; } } };
            const g: Record<string, unknown> = {
                Math, Date, JSON, Object, Array, String, Number, Error, isFinite, WeakMap, Float64Array,
                console: { log() { }, warn() { }, error() { } },
                performance: { now: () => r.clock.now, mark() { } },
                requestAnimationFrame: (cb: (ts: number) => void) => { q.push(cb); return 0; },
                setTimeout: () => 0,
                defaultmapsettings: { videoSkins: true, videoSkinsMusic2: true, noNames: true, autoHideNames: false, fpsLimit: 0, jellyPhisycs: false, cellPhysicsMode: '' },
                defaultSettings: { namesScale: 1 }, application: { setAutoHideCellInfo: () => false },
                document: { getElementById: () => null, hidden: false },
                legendmod: { cells: [cell], gameMode: ':ffa' },
                checkVideosShown: (u: string, n: string, s: number, gp?: boolean) => r.reg.presented(u, n, s, gp),
                _lmVideoSkins: { frame: (route: number) => r.reg.frame(route), eligible: (n: string) => r.reg.eligible(n) },
                lmMultiboxRingPlayer: () => 0
            };
            g['window'] = g;
            vm.createContext(g);
            const dr = vm.runInContext('({' + loopSrc + frameSrc + ',\n' + presentSrc +
                ', _lmDeformCullPad() { return 0; }, _lmCullNickReach() { return 0; }, _jellyFrameId: 1, camX: 0, camY: 0, scale: 1, canvasWidth: 1000, canvasHeight: 1000 })', g) as LoopDr;
            g['drawRender'] = dr;
            Object.assign(dr, {
                canvas: { style: { filter: '' } }, _lmFinishRenderTiming() { },
                _lmPixiPollLost: (p: FakeP) => { if (p.lostNow) p.lost = true; return p.lostNow; },
                _lmPixiActive: () => true, _lmPixiFxClose() { }, _lmPixiRawReset() { }, _lmPxSettle() { }, _lmPixiGridDraw() { },
                _lmPixiSlotsSync: (p: FakeP) => { if (mode === 'slot') p.linkFail = 'ordered slot upload failed'; },
                _lmPixiBackendOf: () => 'webgl', _lmPixiBridgeSync() { }, _lmPixiExtras() { }, _lmPixiAbortCellScene() { },
                _lmPixiFail: (e: unknown) => { fails.push(String(e)); },
                /* the scene as renderFrame runs it (its try: the cells, then the flush; its catch: the flush of a failed scene) */
                renderFrame(): false | void {
                    dr._jellyFrameId++;
                    if (mode === 'missing') return false;
                    const gpu = mode !== 'canvas' && mode !== 'lostCanvas';
                    dr['_lmFrameGL'] = gpu;
                    r.reg.draw('dl', 'T', 0);
                    try {
                        if (gpu) { cell['_webglRendered'] = false; dr._lmVidShownMark(cell, 'dl', 3); cell['_webglRendered'] = true; }
                        else (g['checkVideosShown'] as (u: string, n: string, s: number) => void)('dl', 'T', 0);
                        if (mode === 'throw') throw new Error('scene');
                        dr._lmVidShownFlush(gpu);
                    } catch (eScene) {
                        dr._lmVidShownFlush(false, false);
                        throw eScene;
                    }
                }
            });
            dr._lmScheduleFrame();
            const frames = (m: string, ms: number, each?: () => void): string[] => {
                const out: string[] = [];
                mode = m;
                for (let t = 0; t < ms; t += 16) {
                    P.lostNow = mode === 'lostCanvas'; P.lost = P.lostNow; P.linkFail = null; P.frameN++;
                    P.textBadFrame = mode === 'present' ? P.frameN : -1;
                    dr['_lmPixi'] = mode === 'canvas' ? null : P;
                    const cb = q.shift();
                    if (cb) cb(r.clock.now);
                    if (out.indexOf(String(dr._lmFrameOutcome)) < 0) out.push(String(dr._lmFrameOutcome));
                    advanceClock(r.clock, 16);
                    if (each) each();
                }
                return out;
            };
            return { r, v, frames, fails };
        };
        const r06: Record<string, { max: number; last: number; outcomes: string[] }> = {};
        for (const m of ['present', 'loss', 'slot', 'throw', 'missing', 'canvas', 'lostCanvas', 'ok']) {
            const L = loop();
            let max = 0;
            const outcomes = L.frames(m, 3000, () => { max = Math.max(max, L.v.volume); });
            r06[m] = { max, last: L.v.volume, outcomes };
        }
        const rc = loop();
        let rcMax = 0;
        rc.frames('slot', 1500, () => { rcMax = Math.max(rcMax, rc.v.volume); });
        rc.frames('ok', 1500);
        const recovered = rcMax === 0 && Math.abs(rc.v.volume - LEVEL) < EPS;
        const fl = loop();
        fl.frames('ok', 1500);
        const flLevel = fl.v.volume, flS: number[] = [];
        fl.frames('loss', 6000, () => { flS.push(fl.v.volume); });
        const heldIdx = Math.floor(900 / 16);
        const fadeOk = Math.abs(flLevel - LEVEL) < EPS && mono(flS, false) && Math.max(...flS) <= LEVEL + EPS && Math.abs((flS[heldIdx] as number) - LEVEL) < EPS &&
            (flS[flS.length - 1] as number) < LEVEL - 0.1;
        /* Canvas2D alone: T's PixiJS show of that frame is no show, U's drawImage is */
        const cv = vsRig({ top5: [{ nick: 'T', mass: 30000 }, { nick: 'U', mass: 30000 }], syncPlay: true });
        cv.own = ownOf(1, 'u1', 'u2', false);
        cv.draws = [['u1', 'A', 1, true], ['dl', 'T', 0, false], ['du', 'U', 0, true]];
        cv.route = 1;
        cv.run(1500, () => { cv.reg.presented('dl', 'T', 0, true); });
        const cvOk = (cv.videos.get('dl') as VsVideo).volume === 0 && Math.abs((cv.videos.get('du') as VsVideo).volume - LEVEL) < EPS;
        const rf = (h: string): string => testHelpers.needBlock(rfJs, h, 'render-frame.js');
        const rfr = rf('renderFrame() {'), flushB = rf('_lmVidShownFlush(ok, done) {'), doneB = rf('_lmVidFrameDone(outcome) {');
        const renderB = loopSrc.slice(loopSrc.indexOf('        render() {'), loopSrc.indexOf('        _lmScheduleFrame() {'));
        const outAt = renderB.indexOf("drawRender._lmFrameOutcome = !_lmPrepared ? 'failed'");
        const srcOk = loopSrc.length > 0 && outAt > 0 && renderB.indexOf('drawRender._lmVidFrameDone(drawRender._lmFrameOutcome)') > outAt &&
            /this\._lmVidShownFlush\(unifiedWebGLWorldOK\)/.test(rfr) && /this\._lmVidShownFlush\(false, false\)/.test(rfr) &&
            !/_lmVideoSkins\.frame\(/.test(flushB) && /_lmVideoSkins\.frame\(route\)/.test(doneB) && (rfJs.match(/_lmVideoSkins\.frame\(/g) || []).length === 1;
        const failRoutes = ['present', 'loss', 'slot', 'throw', 'missing'];
        const r06ok = failRoutes.every((m) => (r06[m] as { max: number }).max === 0) &&
            (r06['present'] as { outcomes: string[] }).outcomes.join() === 'failed' && (r06['loss'] as { outcomes: string[] }).outcomes.join() === 'failed' &&
            (r06['slot'] as { outcomes: string[] }).outcomes.join() === 'failed' && (r06['throw'] as { outcomes: string[] }).outcomes.join() === 'failed' && (r06['missing'] as { outcomes: string[] }).outcomes.join() === 'failed' &&
            ['canvas', 'lostCanvas', 'ok'].every((m) => Math.abs((r06[m] as { last: number }).last - LEVEL) < EPS) &&
            (r06['canvas'] as { outcomes: string[] }).outcomes.join() === 'canvas' && (r06['lostCanvas'] as { outcomes: string[] }).outcomes.join() === 'canvas' &&
            (r06['ok'] as { outcomes: string[] }).outcomes.join() === 'submitted' && recovered && fadeOk && cvOk && srcOk;
        check('video skins (#244 follow-up R244-06): with the built game loop, _lmPixiPresent and frame bookkeeping, an accepted PixiJS video cell is heard only once its frame was submitted: a failed present, a context loss, a failed ordered slot upload or a scene that threw after the candidate was taken: silent for 3 s; Canvas2D (PixiJS off or lost) and submitted frames: the level; after slot failures, submitted frames: the level; heard, then frames lost: kept for SEEN, then a monotonic fade; a Canvas2D-only frame counts its drawImage, no PixiJS show',
            r06ok,
            JSON.stringify({ r06, rcMax, rcLast: rc.v.volume, flLevel, flHeld: flS[heldIdx], flLast: flS[flS.length - 1], cv: [(cv.videos.get('dl') as VsVideo).volume, (cv.videos.get('du') as VsVideo).volume], srcOk }));
        /* R244-07: a rise that only another player's video on screen allowed stops where the element is when that video
         * is no longer in the last completed frame: T (top 5) shown, the tick starts its rise from silence; T leaves 0 to
         * 3 frames after the rise started (0: before its first audible step), its nick draws another URL, or the frames
         * fail: the element's volume, read after every ramp frame, never goes above its volume at the departure; frames
         * that stall: the rise stops once the last completed frame is FRESH old; U, sharing the URL, still shown: the rise
         * goes on to the level; T back on screen: the level; on screen all the time: a monotonic rise to the level */
        type RiseRes = { at: number; max: number; last: number; s: number[] };
        const rise = (dep: string, k: number): RiseRes => {
            const r = vsRig({ top5: [{ nick: 'T', mass: 30000 }, { nick: 'U', mass: 30000 }], syncPlay: true });
            r.own = ownOf(1, 'u1', 'u2', false);
            const A: [string, string, number, boolean?] = ['u1', 'A', 1, true];
            r.draws = dep === 'shared' ? [A, ['dl', 'T', 0, true], ['dl', 'U', 0, true]] : [A, ['dl', 'T', 0, true]];
            let started = false;
            for (let f = 0; f < 200 && !started; f++) {
                r.pass();
                for (let ms = 0; ms < 16 && !started; ms++) {
                    advanceClock(r.clock, 1);
                    const s = r.reg.state('dl');
                    started = !!(s && s.ramp && s.ramp.to > 0);
                }
            }
            const v = r.videos.get('dl') as VsVideo;
            if (k) r.run(16 * k);
            const at = started ? v.volume : -1;
            if (dep === 'leave' || dep === 'back') r.draws = [A, ['dl', 'T', 0, false]];
            else if (dep === 'url') r.draws = [A, ['d2', 'T', 0, true]];
            else if (dep === 'shared') r.draws = [A, ['dl', 'T', 0, false], ['dl', 'U', 0, true]];
            else if (dep === 'fail') r.route = 0;
            else if (dep === 'stall') r.frames = false;
            const s: number[] = [];
            r.pass();
            r.run(dep === 'back' ? 160 : 640, () => { s.push(v.volume); });
            if (dep === 'back') { r.draws = [A, ['dl', 'T', 0, true]]; r.run(1500, () => { s.push(v.volume); }); }
            return { at, max: Math.max(at, ...s), last: v.volume, s };
        };
        const r07: Record<string, RiseRes> = {};
        for (const dep of ['leave', 'url', 'fail']) for (let k = 0; k < 4; k++) r07[dep + k] = rise(dep, k);
        for (const dep of ['stall', 'shared', 'back', 'stay']) r07[dep] = rise(dep, 1);
        const R7 = (k: string): RiseRes => r07[k] as RiseRes;
        const stopIdx = Math.ceil((250 + 48) / 16);
        const stallS = R7('stall').s;
        const r07ok = ['leave', 'url', 'fail'].every((d) => [0, 1, 2, 3].every((k) => R7(d + k).at >= 0 && R7(d + k).max <= R7(d + k).at + EPS && R7(d + k).at < LEVEL - 0.1)) &&
            R7('leave0').at === 0 && R7('leave0').max === 0 &&
            stallS.slice(stopIdx).every((x) => x <= (stallS[stopIdx] as number) + EPS) && R7('stall').max < LEVEL - EPS &&
            Math.abs(R7('shared').last - LEVEL) < EPS && mono(R7('shared').s, true) &&
            Math.abs(R7('back').last - LEVEL) < EPS && Math.abs(R7('stay').last - LEVEL) < EPS && mono(R7('stay').s, true);
        check('video skins (#244 follow-up R244-07): another player\'s rising volume stops where it is once his video is no longer in the last completed frame (left 0..3 frames after the rise started, also before its first audible step; another URL; failed frames: never above the volume at that moment), stalled frames stop it after FRESH, a still shown player sharing the URL and a return on screen reach the level, and on screen it rises monotonically to the level',
            r07ok,
            JSON.stringify(Object.fromEntries(Object.entries(r07).map(([k, x]) => [k, { at: x.at, max: x.max, last: x.last }]))));
        /* R244-08 (review 7707591778): one URL shared by T (24,000 mass: the level) and U (2,400: U_LV, proportional
         * volume), both on screen; the tick starts the rise from silence. T leaves 0, 1, 3 or 8 frames after the rise
         * started (0: before its first audible step; 8: the element already above U_LV): no volume set after that is
         * above U_LV or the volume at the departure, whichever is higher; below U_LV it rises to U_LV; above it, kept
         * (no cut), then faded down to U_LV, never below. Equal masses: the level. U leaves, T stays: the level. Both
         * leave: never above the departure. T back on screen (alone, or with U): the level. Our own controlled
         * player sharing the URL: its own level, no screen needed */
        const U_LV = LEVEL * Math.sqrt(2400 / 2.4) * 0.01;
        type Rise8 = { at: number; vols: number[]; s: number[]; last: number };
        const rise8 = (dep: string, k: number, uMass = 2400): Rise8 => {
            const r = vsRig({ top5: [{ nick: 'T', mass: 24000 }, { nick: 'U', mass: uMass }], syncPlay: true, proportional: true });
            const ownUrl = dep === 'own' ? 'dl' : 'u1';
            r.own = ownOf(1, ownUrl, 'u2', false);
            const A: [string, string, number, boolean?] = [ownUrl, 'A', 1, true];
            const T: [string, string, number, boolean?] = ['dl', 'T', 0, true], U: [string, string, number, boolean?] = ['dl', 'U', 0, true];
            r.draws = [A, T, U];
            let started = false;
            for (let f = 0; f < 200 && !started; f++) {
                r.pass();
                for (let ms = 0; ms < 16 && !started; ms++) {
                    advanceClock(r.clock, 1);
                    const s = r.reg.state('dl');
                    started = !!(s && s.ramp && s.ramp.to > 0);
                }
            }
            const v = r.videos.get('dl') as VsVideo;
            if (k) r.run(16 * k);
            const at = started ? v.volume : -1, from = v.vols.length;
            r.draws = dep === 'uLeaves' ? [A, T] : dep === 'both' ? [A] : [A, U];
            const s: number[] = [];
            r.run(2500, () => { s.push(v.volume); });
            if (dep === 'swap') { r.draws = [A, T]; r.run(1500, () => { s.push(v.volume); }); }
            else if (dep === 'back') { r.draws = [A, T, U]; r.run(1500, () => { s.push(v.volume); }); }
            return { at, vols: v.vols.slice(from), s, last: v.volume };
        };
        const r08: Record<string, Rise8> = {};
        for (const k of [0, 1, 3, 8]) r08['leave' + k] = rise8('leave', k);
        r08['equal'] = rise8('leave', 0, 24000);
        for (const dep of ['uLeaves', 'both', 'swap', 'back', 'own']) r08[dep] = rise8(dep, dep === 'own' ? 0 : 1);
        const R8 = (k: string): Rise8 => r08[k] as Rise8;
        const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;
        const leaveOk = [0, 1, 3, 8].every((k) => {
            const x = R8('leave' + k), top = Math.max(x.at, U_LV);
            return x.at >= 0 && x.vols.every((y) => y <= top + EPS) && x.s.every((y) => y >= Math.min(x.at, U_LV) - EPS) && near(x.last, U_LV) && mono(x.s, x.at <= U_LV);
        }) && R8('leave0').at === 0 && R8('leave8').at > U_LV + 0.05 && R8('leave3').at < U_LV;
        const r08ok = leaveOk && near(R8('equal').last, LEVEL) && mono(R8('equal').s, true) && near(R8('uLeaves').last, LEVEL) && mono(R8('uLeaves').s, true) &&
            R8('both').vols.every((y) => y <= R8('both').at + EPS) && R8('both').last <= R8('both').at + EPS &&
            near(R8('swap').last, LEVEL) && R8('swap').vols.every((y) => y <= LEVEL + EPS) && near(R8('back').last, LEVEL) && near(R8('own').last, LEVEL);
        check('video skins (#244 follow-up R244-08): one URL with proportional volumes, the louder player (T) leaves the screen while the quieter one (U) stays: no volume above U\'s level or the volume at the departure (left before the first audible step, mid-rise, above U\'s level: kept, then faded to U\'s level, never cut); equal masses, U leaving, T back on screen (alone or with U) and our own controlled player sharing the URL reach the level; both leaving never rise',
            r08ok,
            JSON.stringify({ U_LV, r: Object.fromEntries(Object.entries(r08).map(([k, x]) => [k, { at: x.at, max: Math.max(x.at, ...x.vols), last: x.last }])) }));
    }
    /* #169: unified SpawnEffectController across P1-P6 (app-life-events, own-cell-lifecycle,
     * render-el-map, spect/unit-own, spect/unit-transform, app-ppv7 Rotate Map): both packet arrival
     * orders, >150ms delayed cell, (0,0) valid anchor, nonzero mapOffsetX/Y, per-slot colour ownership,
     * PROVISIONAL->VERIFIED deferral, passive spectator ignored, focus independence, staggered expiry, and Rotate Map */
    {
        const rd = (rel: string): string => fs.readFileSync(path.join(_lmResolvePath('LMexpress'), rel), 'utf8').replace(/\r\n/g, '\n');
        const elMapJs = rd('engine/core/render/render-el-map.js');
        const leJs = rd('engine/core/app/app-life-events.js');
        const ownJs = rd('engine/core/world/own-cell-lifecycle.js');
        const uOwnJs = rd('engine/spect/unit-own.js');
        const uXfJs = rd('engine/spect/unit-transform.js');
        const ppv7Js = rd('engine/core/app/app-ppv7.js');

        let clockNow = 10000;
        const timers: Array<() => void> = [];
        const conn: Record<string, unknown> & {
            play: boolean; playerColor: string | null; gameMode: string;
            playerCells: unknown[]; playerCellsMulti: unknown[]; playerCellIDs: number[];
            mapOffsetX: number; mapOffsetY: number; mapMinX: number; mapMinY: number; mapMaxX: number; mapMaxY: number;
            viewXTrue: number; viewYTrue: number; playerX: number; playerY: number;
            _connectSeq: number; _lmLife: number; _lmAliveEnd: number;
            _lmOwnCellAdopt(c: unknown, col: string | null, raw: string | null): void;
            translateX(x: number): number; translateY(y: number): number;
        } = {
            play: false, playerColor: null, gameMode: ':ffa',
            playerCells: [], playerCellsMulti: [], playerCellIDs: [],
            mapOffsetX: 3200, mapOffsetY: -1800, mapMinX: -7071, mapMinY: -7071, mapMaxX: 7071, mapMaxY: 7071,
            viewXTrue: 9000, viewYTrue: -9000, playerX: 9000, playerY: -9000,
            _connectSeq: 1, _lmLife: 0, _lmAliveEnd: 0, isLegendWorld: false, serverType: 'agario', _lmElGameOverCancel() { },
            vector: [[0, 0], [1, 0], [0, 1], [1, 1]], vnr: 0,
            indexedCells: {}, ghostCells: [], removedCells: [], deathLocations: [],
            translateX: (x: number) => -x,
            translateY: (y: number) => -y,
            _lmOwnCellAdopt() { }
        };
        const profs = [
            { color: '' },
            { color: '#ff0000' },
            { color: '#0088ff' },
            { color: '#00cc55' },
            { color: '#ffcc00' },
            { color: '#9933ff' },
            { color: '#ff8800' }
        ];
        const sCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } },
            Math, Number, Object, Array, Map, Set, String, Boolean, isFinite,
            Date: { now: () => clockNow },
            performance: { now: () => clockNow },
            setTimeout: (f: () => void) => { timers.push(f); return timers.length; },
            clearTimeout() { },
            document: { getElementById: () => null },
            defaultmapsettings: { spawnWaveEffect: true, reducedMotion: true, myCustomColor: true },
            profiles: profs,
            ogarcopythelb: { nick: 'P1', skinURL: '' },
            lmIdxOf: (a: Array<Record<string, unknown>>, item: Record<string, unknown>, k: string) => typeof item[k] === 'number' && a[item[k] as number] === item ? (item[k] as number) : a.indexOf(item),
            indexedPush: (a: Array<Record<string, unknown>>, item: Record<string, unknown>, k: string) => { item[k] = a.length; a.push(item); },
            lmTimeAlive() { },
            _isExpandingLandClient: () => false,
            LegendModSpawn() { },
            lmObsIds: () => null,
            lmFoodRefInvalidate() { },
            lmFoodSyncSource() { },
            lmGhostOrientationCounts: () => [0, 0, 0, 0],
            lmDecideOrientation: () => -1,
            LM_WORLD_SIZE: 14142,
            LM_GHOST_MAX_DT: 4000,
            LM_GHOST_TOL0: 350,
            LM_GHOST_SPEED: 0.5,
            LM_GHOST_MASS: 0.4,
            LM_GHOST_VOTE_GAP: 500,
            lmRawToWorld: (x: number, off: number, s: number, d: number, k: number) => s * k * (x + off) + d,
            lmWorldToRaw: (x: number, off: number, s: number, d: number, k: number) => (x - d) / (s * k) - off,
            lmSpectIdx: () => ({
                push(a: Array<Record<string, unknown>>, item: Record<string, unknown>, k: string) { item[k] = a.length; a.push(item); },
                remove(a: Array<Record<string, unknown>>, item: Record<string, unknown>, k: string) { const i = a.indexOf(item); if (i >= 0) { a.splice(i, 1); item[k] = -1; } }
            }),
            lmUnitProfileIdx: (sp: { slotId?: number; number: number }) => sp.slotId || sp.number,
            lmPreloadUnitSkin() { },
            loadMultiCellSkin() { },
            lmMbPlayerEvent() { },
            lmGhostListExpired: () => true,
            lmGhostOfName: () => -1,
            lmMainCentre: () => 0,
            lmMainScale: () => 1,
            lmDisplayFlip: (v: number) => v,
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            Spect: Object.assign(function () { }, { prototype: {}, _lmWallOff: () => 0 }),
            LMEvents: { _has: () => false, emit() { } },
            drawRender: {},
            application: {
                selectedProfile: 1,
                sendPlayerSpawn() { },
                clearOwnCustomSkin() { },
                cacheCustomSkin() { },
                _lmSpawnGen: 0,
                _lmSpawnTries: 0,
                _lmLifeStartAt: 0
            },
            legendmod: conn,
            ogario: conn
        };
        sCtx['window'] = sCtx;
        sCtx['LM'] = conn;
        vm.createContext(sCtx);
        vm.runInContext(elMapJs, sCtx);
        vm.runInContext(ownJs, sCtx);
        vm.runInContext(uOwnJs, sCtx);
        vm.runInContext(uXfJs, sCtx);
        vm.runInContext(leJs, sCtx);

        const dr = sCtx['drawRender'] as {
            _spawnEffects: { getEffects(): Array<{ slot?: number; life?: number; x: number; y: number; color: string; startTime: number }>; getPending(s: number): unknown; prune(t: number): void; rotate(fn: (x: number, y: number) => { x: number; y: number }): void; reset(): void };
            _lmResetSpawnEffects(): void;
        };
        const appObj = sCtx['application'] as { selectedProfile: number; _lmSpawnGen: number; _lmLifeStartAt: number; onPlayerSpawn(): void; onPlayerDeath?(): void };
        const SpecProto = (sCtx['Spect'] as { prototype: Record<string, unknown> }).prototype;

        /* 1. Ownership-before-cell, >150 ms delay, nonzero mapOffsetX/Y, valid (0,0) */
        conn._lmLife = 1;
        conn.play = true;
        appObj.onPlayerSpawn();
        const beforeCell = dr._spawnEffects.getEffects().length;
        clockNow += 300; /* > 150 ms old retry */
        const c1 = { id: 101, x: 0, y: 0, color: '#00aa00', rawServerColor: '#00aa00' };
        conn._lmOwnCellAdopt(c1, '#00aa00', '#00aa00');
        const eff1 = dr._spawnEffects.getEffects().slice();
        const case1Ok = beforeCell === 0 && eff1.length === 1 && eff1[0]!.x === 0 && eff1[0]!.y === 0 && eff1[0]!.color === '#ff0000' && eff1[0]!.startTime === 10300;

        /* 2. Cell-before-ownership + rapid respawn */
        dr._lmResetSpawnEffects();
        conn.playerCells = [];
        conn.play = false;
        conn.playerColor = null;
        conn._lmLife = 2;
        appObj._lmLifeStartAt = 0;
        const c2 = { id: 102, x: 250, y: -400, color: '#00bb22', rawServerColor: '#00bb22' };
        conn._lmOwnCellAdopt(c2, '#00bb22', '#00bb22');
        const beforeAck = dr._spawnEffects.getEffects().length;
        conn.play = true;
        appObj.onPlayerSpawn();
        appObj.onPlayerSpawn(); /* duplicate call on retry must not duplicate */
        const eff2 = dr._spawnEffects.getEffects().slice();
        const case2Ok = beforeAck === 0 && eff2.length === 1 && eff2[0]!.x === 250 && eff2[0]!.y === -400 && eff2[0]!.color === '#ff0000';

        /* 3. Pending invalidated on death / server reconnect */
        dr._lmResetSpawnEffects();
        conn.playerCells = [];
        conn._lmLife = 3;
        conn.play = true;
        appObj._lmLifeStartAt = 0;
        appObj.onPlayerSpawn();
        conn._connectSeq = 2;
        conn._lmLife = 4;
        const staleC = { id: 103, x: 999, y: 999, color: '#111111' };
        conn._lmOwnCellAdopt(staleC, '#111111', '#111111');
        const case3Ok = dr._spawnEffects.getEffects().length === 0;

        /* 4. Concurrent P1-P6 + PROVISIONAL->VERIFIED deferral + passive spectator ignored + focus change + expiry + Rotate Map */
        dr._lmResetSpawnEffects();
        clockNow = 20000;
        conn._connectSeq = 3;
        conn._lmLife = 10;
        conn.play = true;
        conn.playerCells = [];
        appObj._lmLifeStartAt = 0;
        const p1Cell = { id: 201, x: 100, y: -100, color: '#ff0000' };
        conn._lmOwnCellAdopt(p1Cell, '#ff0000', '#ff0000');
        appObj.onPlayerSpawn();

        const makeUnit = (slot: number, source: number, player: boolean, ori: 'PROVISIONAL' | 'VERIFIED', x: number, y: number, color: string) => {
            const own: Array<Record<string, unknown>> = [];
            const ids = new Set<number>([1000 + slot]);
            const u = Object.create(SpecProto) as Record<string, unknown> & {
                _lmAdoptOwn(c: unknown): boolean;
                _lmOriSet(s: string): void;
                _lmApplyTransform?(sx: number, sy: number, dx: number, dy: number): void;
            };
            Object.assign(u, {
                player, slotId: slot, number: source, slotEpoch: 1, connectionGeneration: 1, _lmLife: 0,
                active: false, _lmRemoved: false, integrity: true, _lmSameFrame: false, mapOffsetFixed: true,
                _lmOri: ori, fixX: 1, fixY: 1, fix3x: 0, fix3y: 0, _lmKX: 1, _lmKY: 1, mapOffsetX: 0, mapOffsetY: 0,
                playerColor: null, nick: 'U' + slot, _lmOwn: own, _lmOwnIds: ids, _lmOwnIdList: [1000 + slot], playerCellIDs: [1000 + slot],
                sendCursor() { }, _lmUnitSync() { }, _lmClearElStartupTimer() { }
            });
            const uc = { id: 1000 + slot, x, y, spectator: source, _lmGen: 1, _lmRawColor: color, color };
            conn['indexedCells'] = conn['indexedCells'] || {};
            (conn['indexedCells'] as Record<string, unknown>)[String(uc.id)] = uc;
            u._lmAdoptOwn(uc);
            return { u, uc };
        };

        /* P2 starts PROVISIONAL at mirrored position (-200, 300), deferred until VERIFIED */
        const u2 = makeUnit(2, 2, true, 'PROVISIONAL', -200, 300, '#0088ff');
        const p2Deferred = dr._spawnEffects.getEffects().length === 1; /* only P1 so far */
        clockNow += 120;
        u2.uc.x = 200; u2.uc.y = -300;
        u2.u._lmOriSet('VERIFIED');
        makeUnit(3, 3, true, 'VERIFIED', 300, -400, '#00cc55');
        makeUnit(4, 4, true, 'VERIFIED', 400, -500, '#ffcc00');
        makeUnit(5, 5, true, 'VERIFIED', 500, -600, '#9933ff');
        makeUnit(6, 6, true, 'VERIFIED', 600, -700, '#ff8800');
        /* Passive spectator (player: false) + another unit with same colour as P1 */
        const specPassive = makeUnit(2, 9, false, 'VERIFIED', 777, 888, '#abcdef');
        void specPassive;
        sCtx['multiboxPlayerEnabled'] = 3; /* focus switch must not alter or cancel active bursts */
        const allSix = dr._spawnEffects.getEffects().slice();
        const coloursDistinct = new Set(allSix.map((e) => e.color)).size === 6;
        const p2AtVerified = allSix.some((e) => e.slot === 2 && e.x === 200 && e.y === -300 && e.color === '#0088ff');

        /* Staggered expiry: advance to 20000 + 1410 -> P1 expired, P2..P6 still live */
        clockNow = 21410;
        dr._spawnEffects.prune(clockNow);
        const fiveLeft = dr._spawnEffects.getEffects().length === 5 && dr._spawnEffects.getEffects().every((e) => e.slot !== 1);

        /* Rotate Map flip across active bursts */
        const rotSrc = testHelpers.needBlock(ppv7Js, '        _retranslateAllOnFlip(', 'app-ppv7.js');
        const rotFn = vm.runInContext(testHelpers.coordSpacesSource() + '(function(){ return ({' + rotSrc + '})._retranslateAllOnFlip; })()', sCtx) as (ox: boolean, oy: boolean, m: number[]) => void;
        sCtx['_lmMbTrails'] = [];
        rotFn.call({ targetStatus: 0 }, false, false, [1, 1]);
        const afterRot = dr._spawnEffects.getEffects().slice();
        const rotOk = afterRot.some((e) => e.slot === 2 && e.x === -200 && e.y === 300) && afterRot.some((e) => e.slot === 6 && e.x === -600 && e.y === 700);

        check('#169 spawn burst controller: P1-P6 independent colours/coords, (0,0) & >150ms cell, both arrival orders, PROVISIONAL deferral, passive spectator ignored, focus/expiry & Rotate Map',
            case1Ok && case2Ok && case3Ok && p2Deferred && allSix.length === 6 && coloursDistinct && p2AtVerified && fiveLeft && rotOk,
            JSON.stringify({ case1Ok, case2Ok, case3Ok, p2Deferred, n: allSix.length, coloursDistinct, p2AtVerified, fiveLeft, rotOk }));
    }
    /* Long sessions: a unit's raw-map miss reads LM.indexedCells through Reflect.get. A keyed load of the
     * new id string there kept every such string in _lmCellOf's own feedback in Chrome 158 (570000 strings,
     * 17 MB after 150 s of a 3-connection world, never released; Node's V8 does not keep them, so the
     * source form is checked). The function's body: no keyed load of LM.indexedCells, the Reflect.get read */
    {
        const src = fs.readFileSync(path.join(_lmResolvePath('LMexpress'), 'engine/spect/unit-own.js'), 'utf8').replace(/\r\n/g, '\n');
        const at = src.indexOf('        _lmCellOf(ids, rawId, id) {'), body = at >= 0 ? src.slice(at, src.indexOf('\n        },', at)) : '';
        check('long sessions: Spect._lmCellOf reads LM.indexedCells with Reflect.get (no keyed load of a new id string: its feedback kept every string in Chrome)',
            !!body && /Reflect\.get\(legendmod\.indexedCells, '' \+ id\)/.test(body) && !/indexedCells\[/.test(body), body.slice(0, 120));
        /* the same in _lmIdsFor's check of the raw map against a replaced index: its callback's keyed
         * load of each entry's new id string held 24090 strings after the bench world's start */
        /* (the check lives in the observation index owner, mb-observations.js lmObsIndex.rawFor, #253 WE-04) */
        const obsSrc = fs.readFileSync(path.join(_lmResolvePath('LMexpress'), 'engine/core/multibox/mb-observations.js'), 'utf8').replace(/\r\n/g, '\n');
        const at2 = obsSrc.indexOf('    rawFor(src, idx) {'), body2 = at2 >= 0 ? obsSrc.slice(at2, obsSrc.indexOf('\n    }', at2)) : '';
        check('long sessions: Spect._lmIdsFor checks its raw map against a replaced LM.indexedCells with Reflect.get (no keyed load of a new id string)',
            !!body2 && /Reflect\.get\(idx, '' \+ c\.id\)/.test(body2) && !/idx\[/.test(body2) && /lmObsIndex\.rawFor\(/.test(src), body2.slice(0, 160));
    }
    /* SP-10..SP-13: relay close independence, delayed multibox calibration raw-frame preservation,
     * duplicate spawn pending cleanup, and real gameplay closeConnection isolation */
    {
        const rd = (rel: string): string => fs.readFileSync(path.join(_lmResolvePath('LMexpress'), rel), 'utf8').replace(/\r\n/g, '\n');
        const elMapJs = rd('engine/core/render/render-el-map.js');
        const leJs = rd('engine/core/app/app-life-events.js');
        const ownJs = rd('engine/core/world/own-cell-lifecycle.js');
        const uOwnJs = rd('engine/spect/unit-own.js');
        const uXfJs = rd('engine/spect/unit-transform.js');
        const ppv7Js = rd('engine/core/app/app-ppv7.js');
        const clockNow = 30000;
        const conn: Record<string, unknown> = {
            play: false, playerColor: null, gameMode: ':ffa',
            playerCells: [], playerCellsMulti: [], playerCellIDs: [],
            mapOffsetX: 0, mapOffsetY: 0, mapMinX: -7071, mapMinY: -7071, mapMaxX: 7071, mapMaxY: 7071,
            _connectSeq: 1, _lmLife: 0, _lmAliveEnd: 0, isLegendWorld: false, serverType: 'agario', _lmElGameOverCancel() { },
            vector: [[0, 0]], vnr: 0, indexedCells: {}, ghostCells: [], removedCells: [], deathLocations: []
        };
        const spCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Math, Number, Object, Array, Map, Set, String, Boolean, isFinite,
            Date: { now: () => clockNow }, performance: { now: () => clockNow }, setTimeout: () => 1, clearTimeout() { },
            document: { getElementById: () => null },
            defaultmapsettings: { spawnWaveEffect: true, reducedMotion: true, myCustomColor: true },
            profiles: [{ color: '' }, { color: '#ff0000' }, { color: '#0088ff' }],
            ogarcopythelb: { nick: 'P1', skinURL: '' },
            lmIdxOf: (a: Array<Record<string, unknown>>, item: Record<string, unknown>, k: string) => typeof item[k] === 'number' && a[item[k] as number] === item ? (item[k] as number) : a.indexOf(item),
            indexedPush: (a: Array<Record<string, unknown>>, item: Record<string, unknown>, k: string) => { item[k] = a.length; a.push(item); },
            lmTimeAlive() { }, _isExpandingLandClient: () => false, LegendModSpawn() { }, lmObsIds: () => null,
            lmFoodRefInvalidate() { }, lmFoodSyncSource() { },
            lmGhostOrientationCounts: () => [0, 0, 0, 0], lmDecideOrientation: () => -1,
            LM_WORLD_SIZE: 14142, LM_GHOST_MAX_DT: 4000, LM_GHOST_TOL0: 350, LM_GHOST_SPEED: 0.5, LM_GHOST_MASS: 0.4, LM_GHOST_VOTE_GAP: 500,
            lmRawToWorld: (x: number, off: number, s: number, d: number, k: number) => s * k * (x + off) + d,
            lmWorldToRaw: (x: number, off: number, s: number, d: number, k: number) => (x - d) / (s * k) - off,
            lmSpectIdx: () => ({
                push(a: Array<Record<string, unknown>>, item: Record<string, unknown>, k: string) { item[k] = a.length; a.push(item); },
                remove(a: Array<Record<string, unknown>>, item: Record<string, unknown>, k: string) { const i = a.indexOf(item); if (i >= 0) { a.splice(i, 1); item[k] = -1; } }
            }),
            lmUnitProfileIdx: (sp: { slotId?: number; number: number }) => sp.slotId || sp.number,
            lmPreloadUnitSkin() { }, loadMultiCellSkin() { }, lmMbPlayerEvent() { }, pauseVideos() { },
            lmGhostListExpired: () => true, lmGhostOfName: () => -1, lmMainCentre: () => 0, lmMainScale: () => 1, lmDisplayFlip: (v: number) => v,
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            Spect: Object.assign(function () { }, { prototype: {}, _lmWallOff: () => 0 }),
            LMEvents: { _has: () => false, emit() { } },
            drawRender: {},
            application: {
                selectedProfile: 1, sendPlayerSpawn() { }, clearOwnCustomSkin() { }, cacheCustomSkin() { },
                _lmSpawnGen: 0, _lmSpawnTries: 0, _lmLifeStartAt: 0, socket: { close() { } }
            },
            legendmod: conn, ogario: conn
        };
        spCtx['window'] = spCtx;
        spCtx['LM'] = conn;
        vm.createContext(spCtx);
        vm.runInContext(elMapJs, spCtx);
        vm.runInContext(ownJs, spCtx);
        vm.runInContext(uOwnJs, spCtx);
        vm.runInContext(uXfJs, spCtx);
        vm.runInContext(leJs, spCtx);
        const closeSrc = testHelpers.needBlock(ppv7Js, '        closeConnection(', 'app-ppv7.js');
        const closeFn = vm.runInContext('(function(){ return ({' + closeSrc + '}).closeConnection; })()', spCtx) as () => void;

        const dr = spCtx['drawRender'] as {
            _spawnEffects: { getEffects(): Array<{ slot?: number; x: number; y: number }>; getPending(s: number): unknown; reset(): void };
            _lmOnUnitSpawn(sp: unknown): boolean;
        };
        const appObj = spCtx['application'] as { _lmLifeStartAt: number; onPlayerSpawn(): void; onPlayerDeath(): void };
        const SpecProto = (spCtx['Spect'] as { prototype: Record<string, unknown> }).prototype;

        /* SP-10: relay closeConnection() during pending P1 spawn must NOT cancel P1 burst */
        conn['_lmLife'] = 1;
        conn['play'] = true;
        appObj.onPlayerSpawn();
        const pendBeforeRelayClose = dr._spawnEffects.getPending(1) !== null;
        closeFn.call(appObj);
        const pendAfterRelayClose = dr._spawnEffects.getPending(1) !== null;
        (conn as { _lmOwnCellAdopt(c: unknown, a: string, b: string): void })._lmOwnCellAdopt(
            { id: 501, x: 42, y: -84, color: '#ff0000' }, '#ff0000', '#ff0000');
        const sp10Ok = pendBeforeRelayClose && pendAfterRelayClose &&
            dr._spawnEffects.getEffects().length === 1 && dr._spawnEffects.getPending(1) === null;

        /* SP-12: duplicate onPlayerSpawn() after P1 spawned must leave pending empty & effects=1 */
        appObj.onPlayerSpawn();
        appObj.onPlayerSpawn();
        const sp12MainOk = dr._spawnEffects.getEffects().length === 1 && dr._spawnEffects.getPending(1) === null;

        /* SP-11 + SP-12(unit): P2 PROVISIONAL at raw (500, -700), player moves +320 before calibration finishes */
        const u2 = Object.create(SpecProto) as Record<string, unknown> & {
            _lmAdoptOwn(c: unknown): boolean;
            _lmOriSet(s: string): void;
        };
        const u2Cell = { id: 2002, _lmRawX: 500, _lmRawY: -700, x: 500, y: -700, spectator: 2, _lmGen: 1, _lmRawColor: '#0088ff', color: '#0088ff' };
        Object.assign(u2, {
            player: true, slotId: 2, number: 2, slotEpoch: 1, connectionGeneration: 1, _lmLife: 0,
            active: false, _lmRemoved: false, integrity: true, _lmSameFrame: false, mapOffsetFixed: true,
            _lmOri: 'PROVISIONAL', fixX: 1, fixY: 1, fix3x: 0, fix3y: 0, _lmKX: 1, _lmKY: 1, mapOffsetX: 0, mapOffsetY: 0,
            playerColor: null, nick: 'U2', _lmOwn: [], _lmOwnIds: new Set([2002]), _lmOwnIdList: [2002], playerCellIDs: [2002],
            sendCursor() { }, _lmUnitSync() { }, _lmClearElStartupTimer() { }
        });
        u2._lmAdoptOwn(u2Cell);
        /* Steer 320 units away BEFORE orientation/calibration resolves */
        u2Cell._lmRawX = 820; u2Cell._lmRawY = -380;
        u2Cell.x = 820; u2Cell.y = -380;
        /* Calibration completes: fixX=-1, fixY=-1, residual=(12,-8); original raw (500,-700) -> (-500+12, 700-8) = (-488, 692) */
        u2['fixX'] = -1; u2['fixY'] = -1; u2['fix3x'] = 12; u2['fix3y'] = -8;
        u2._lmOriSet('VERIFIED');
        /* Duplicate _lmOnUnitSpawn after spawn must not recreate pending */
        dr._lmOnUnitSpawn(u2);
        const u2Eff = dr._spawnEffects.getEffects().find((e) => e.slot === 2);
        const sp11Ok = !!u2Eff && u2Eff.x === -488 && u2Eff.y === 692 && dr._spawnEffects.getPending(2) === null;

        /* SP-10 sanity: real gameplay onPlayerDeath still cancels an unspawned pending entry */
        conn['_lmLife'] = 2;
        conn['play'] = true;
        (conn['playerCells'] as unknown[]).length = 0;
        appObj.onPlayerSpawn();
        const hadPendBeforeDeath = dr._spawnEffects.getPending(1) !== null;
        spCtx['_lmReplayQuiet'] = true;
        appObj.onPlayerDeath();
        spCtx['_lmReplayQuiet'] = false;
        const clearedOnRealDeath = hadPendBeforeDeath && dr._spawnEffects.getPending(1) === null;

        check('#169 SP-10..SP-12: relay disconnect keeps pending spawn, delayed calibration preserves raw spawn coords, duplicate notify leaves no stale pending, real death clears',
            sp10Ok && sp12MainOk && sp11Ok && clearedOnRealDeath,
            JSON.stringify({ sp10Ok, sp12MainOk, sp11Ok, u2Eff, clearedOnRealDeath }));
    }
    /* SP-11A: real Spect packet-processing order (binary opcode 32 + opcode 16 -> _lmApplyWorldDelta -> _lmAdoptOwn)
     * with Cell constructor NOT pre-populating _lmRawX/_lmRawY */
    {
        const R = (rel: string): string => fs.readFileSync(path.join(_lmResolvePath('LMexpress'), '..', rel), 'utf8').replace(/\r\n/g, '\n');
        let clock = 40000;
        const rCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } },
            Math, Number, Object, Array, Map, Set, WeakMap, JSON, String, Boolean, Error, RangeError, TypeError, isFinite,
            Uint8Array, DataView, ArrayBuffer, Int32Array, Buffer, escape, decodeURIComponent,
            Date: { now: () => clock },
            performance: { now: () => clock },
            setTimeout: () => 1,
            clearTimeout() { },
            setInterval: () => 0,
            clearInterval() { },
            WebSocket: { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 },
            createLegendWebSocket: () => ({ readyState: 1, OPEN: 1, close() { }, send() { } }),
            MessageChannel: function (this: { port1: { onmessage: null }; port2: { postMessage(): void } }) {
                this.port1 = { onmessage: null }; this.port2 = { postMessage() { } };
            }
        };
        rCtx['window'] = rCtx;
        vm.createContext(rCtx);
        testHelpers.loadCoordSpaces(rCtx);
        vm.runInContext(sourcePaths.readStateTable(), rCtx);
        vm.runInContext([
            'var spects = window.spects = [];',
            'var defaultmapsettings = window.defaultmapsettings = { shortMass: false, virMassShots: false, spawnWaveEffect: true, reducedMotion: true };',
            'var defaultSettings = window.defaultSettings = { foodColor: "#fff" };',
            'var application = window.application = { teamPlayers: [] }, profiles = window.profiles = [{ color: "" }, { color: "#ff0000" }, { color: "#0088ff" }], toastr = window.toastr = { warning() {} };',
            'window.master = { clientVersion: 1, protocolVersion: 22 };',
            'var lmNetTick = window.lmNetTick = { add() {}, remove() {} };',
            'window.lmCounters = { inc() {} };',
            'var drawRender = window.drawRender = {};',
            /* Notice Cell sets ONLY x/y — _lmRawX/_lmRawY are NOT pre-set by the constructor */
            'function Cell(id, x, y, size, color, isFood, isVirus) { this.id = id; this.x = x; this.y = y; this.size = size; this.color = color; this.isFood = isFood; this.isVirus = isVirus; this.removed = false; }',
            'Cell.prototype.removeCell = function () { if (this.removed) return; this.removed = true; var L = window.legendmod, i = L.cells.indexOf(this); if (i >= 0) L.cells.splice(i, 1); if (L.indexedCells[this.id] === this) delete L.indexedCells[this.id]; if (typeof lmObsUntrack === "function") lmObsUntrack(this); };',
            'window.legendmod1 = Cell;',
            'var legendmod = window.legendmod = { ws: "wss://x", serverType: "agario", integrity: true, cells: [], indexedCells: {}, foodMulti: [], viruses: [], removedCells: [], playerCellsMulti: [], fbOnline: [], cellcolors: {}, gameMode: ":ffa", mapOffsetFixed: true, mapOffsetX: 0, mapOffsetY: 0, mapMinX: -7071, mapMinY: -7071, mapMaxX: 7071, mapMaxY: 7071, vector: [[0,0]], vnr: 0, _lmElGameOverCancel() {}, vanillaskins() {}, rgb2Hex(r, g, b) { return "#" + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1); } }, ogario = legendmod;',
            'function _lmFoodFeeds() { return false; } function lmFoodAdd() {} function lmFoodTouch() {} function lmMbWorldPacket() {}',
            /* the slot profile (mb-players.js, a required core file the page loads before unit-profile.js): none here */
            'function lmMbProfileIdx() { return -1; }',
            'function lmUnitCellId(id, n) { return id + n * 4294967296; }',
            'function lmMbLookPut() { return null; } function lmMbApplyLook() {} function lmMbRawNote() {}',
            'function lmMbCellColor() { return null; } function lmTimeAlive() {} function lmPreloadUnitSkin() {} function loadMultiCellSkin() {} function lmMbPlayerEvent() {}',
            'function lmIdxOf(a, it, k) { return typeof it[k] === "number" && a[it[k]] === it ? it[k] : a.indexOf(it); }',
            'function indexedPush(a, it, k) { it[k] = a.length; a.push(it); }',
            'function lmFoodRefInvalidate() {} function lmFoodSyncSource() {}',
            'function lmGhostOrientationCounts() { return [0,0,0,0]; } function lmDecideOrientation() { return -1; }',
            'var LM_WORLD_SIZE = 14142, LM_GHOST_MAX_DT = 4000, LM_GHOST_TOL0 = 350, LM_GHOST_SPEED = 0.5, LM_GHOST_MASS = 0.4, LM_GHOST_VOTE_GAP = 500;',
            'function lmRawToWorld(x, off, s, d, k) { return s * k * (x + off) + d; }',
            'function lmWorldToRaw(x, off, s, d, k) { return (x - d) / (s * k) - off; }',
            'function lmMainCentre() { return 0; } function lmMainScale() { return 1; }',
            'function _lmMergeDescriptors(t, s) { Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)); }',
            'function lmSpectIdx() { return { push(a,it,k){it[k]=a.length;a.push(it);}, of(a,it,k){return lmIdxOf(a,it,k);}, remove(a,it,k){var i=a.indexOf(it);if(i>=0){a.splice(i,1);it[k]=-1;}}, filter(a){return a;} }; }',
            'function lmUnitProfileIdx(sp) { return sp.slotId || sp.number; }'
        ].join('\n'), rCtx);
        vm.runInContext(R('LMexpress/engine/core/render/render-el-map.js'), rCtx);
        for (const rel of ['LMexpress/engine/core/world/byte-reader.js', 'LMexpress/engine/core/protocols/world-reader.js',
            'LMexpress/engine/core/protocols/opcode-readers.js', 'LMexpress/engine/core/multibox/mb-observations.js',
            'LMexpress/engine/core/multibox/mb-feed-match.js',
            /* the world record steps spect.js shares with the main connection (#253 WE-01) */
            'LMexpress/engine/core/world/cell-index.js']) {
            vm.runInContext(R(rel), rCtx, { filename: rel });
        }
        vm.runInContext('var _lmMbTile = [], _lmMbSrcGen = [];', rCtx);
        const awu = R('LMexpress/engine/core/world/agar-world-updates.js');
        const lay = awu.slice(awu.indexOf('_lmWuLay: {'), awu.indexOf('},', awu.indexOf('sigmally:')) + 1).replace('_lmWuLay:', 'legendmod._lmWuLay =');
        vm.runInContext(lay + ';\nlegendmod._lmWorldWalk = function (v, o, onRec, lay) { return lmWalkWorldLayout(v, o, onRec, lay || this._lmWuLay.agar); };', rCtx);
        for (const f of sourcePaths.spectUnitFiles()) vm.runInContext(fs.readFileSync(f, 'utf8'), rCtx, { filename: f });

        const u2 = vm.runInContext('(function(){ var s = new Spect({ tile: null, staticX: 0, staticY: 0, player: true }); s.number = 2; s.slotId = 2; s.slotEpoch = 1; s.connectionGeneration = 1; s.integrity = true; s.mapOffsetFixed = true; s._lmSameFrame = false; s._lmOri = "PROVISIONAL"; s.fixX = 1; s.fixY = 1; s.fix3x = 0; s.fix3y = 0; s._lmKX = 1; s._lmKY = 1; s.mapOffsetX = 0; s.mapOffsetY = 0; s.protocolKey = 0; s._openedAt = Date.now(); s.sendCursor = function(){}; s._lmUnitSync = function(){}; s._lmClearElStartupTimer = function(){}; spects.push(s); return s; })()', rCtx) as Record<string, unknown> & {
            onmessage(ev: { data: ArrayBuffer }): void;
            _lmOriSet(s: string): void;
        };
        const dr = rCtx['drawRender'] as {
            _spawnEffects: { getEffects(): Array<{ slot?: number; x: number; y: number }>; getPending(s: number): { rawX?: number; rawY?: number } | null };
        };
        const mkWu16 = (id: number, rx: number, ry: number): { data: ArrayBuffer } => {
            const b = new ArrayBuffer(24), dv = new DataView(b);
            dv.setUint8(0, 16);
            dv.setUint16(1, 0, true);
            dv.setUint32(3, id, true);
            dv.setInt32(7, rx, true);
            dv.setInt32(11, ry, true);
            dv.setUint16(15, 50, true);
            dv.setUint8(17, 0); /* flags = 0 */
            dv.setUint32(18, 0, true); /* end records */
            dv.setUint16(22, 0, true); /* removals */
            return { data: b };
        };
        const op32 = new ArrayBuffer(5);
        new DataView(op32).setUint8(0, 32);
        new DataView(op32).setUint32(1, 2002, true);
        u2.onmessage({ data: op32 });
        u2.onmessage(mkWu16(2002, 500, -700)); /* initial spawn packet while PROVISIONAL */
        const pendAfterSpawn = dr._spawnEffects.getPending(2);
        const capturedInitialRaw = !!pendAfterSpawn && pendAfterSpawn.rawX === 500 && pendAfterSpawn.rawY === -700;
        clock += 100;
        u2.onmessage(mkWu16(2002, 820, -380)); /* unit moves +320 before calibration resolves */
        u2['fixX'] = -1; u2['fixY'] = -1; u2['fix3x'] = 12; u2['fix3y'] = -8;
        u2._lmOriSet('VERIFIED');
        const fx = dr._spawnEffects.getEffects().find((e) => e.slot === 2);
        const exactCoords = !!fx && fx.x === -488 && fx.y === 692;
        check('#169 SP-11A: real Spect.updateCells assigns _lmRawX/_lmRawY before _lmAdoptOwn so delayed calibration places spawn at (-488, 692)',
            capturedInitialRaw && exactCoords,
            JSON.stringify({ capturedInitialRaw, pendAfterSpawn, fx }));
    }
}

groups.at('observations');
/* #309 A2-05: empty and invalid-only lists share the same metrics retirement;
 * the real nonempty path, including the existing min/max predicate, is unchanged. */
if (groups.on()) {
    const src = sourceAst.symbols(read('LMexpress/engine/spect/unit-own.js'));
    const calc = src.symbol('calculatePlayerMassAndPosition'), recalc = src.symbol('recalculatePlayerMass');
    const sounds: unknown[][] = [], cues: unknown[][] = [], masses: number[] = [];
    const ctx = vm.createContext({
        defaultmapsettings: {},
        legendmod: { selectBiggestCell: false, _lmStepGameplayCues(_u: unknown, ...args: unknown[]) { cues.push(args); } },
        lmPieceSound(_u: unknown, ...args: unknown[]) { sounds.push(args); },
        lmApplyMassThresholds(_u: unknown, mass: number) { masses.push(mass); }
    });
    const proto = vm.runInContext('({' + calc + ',\n' + recalc + '})', ctx) as object;
    const run = (cells: unknown[], fallback = false) => {
        sounds.length = cues.length = masses.length = 0;
        const u = Object.assign(Object.create(proto), {
            player: true, active: true, number: 2, _lmLife: 7, _lmCentreLife: 6,
            playerX: 123, playerY: -456, playerScore: 10, playerSize: 99, playerMass: 99,
            playerMinMass: 99, playerMaxMass: 99, playerSplitCells: 99,
            STE: 99, MTE: 99, BMTE: 99, BSTE: 99, TTE: 99, PTE: 99, _lmEvMergeN: 3,
            getOwnPlayerCells() { return cells; }, transformReady() { return true; }
        }) as Record<string, unknown> & { calculatePlayerMassAndPosition(c?: unknown[]): void };
        if (fallback) u.calculatePlayerMassAndPosition();
        else u.calculatePlayerMassAndPosition(cells);
        const metrics = ['playerSize','playerMass','playerMinMass','playerMaxMass','playerSplitCells','STE','MTE','BMTE','BSTE','TTE','PTE','_lmEvMergeN'].map(k => u[k]);
        return { metrics, centre: [u['playerX'], u['playerY'], u['_lmCentreLife']], score: u['playerScore'],
            sounds: sounds.slice(), cues: cues.slice(), masses: masses.slice() };
    };
    const a = run([], true);
    const invalid = { x: NaN, y: 1, size: 20, targetSize: 30 };
    const b = run([invalid, { x: 1, y: 1, size: 20, targetSize: 30, removed: true }]);
    const good = { x: 100, y: 200, size: 40, targetSize: 50 };
    const mixed = run([invalid, good]);
    const valid = run([good, { x: 300, y: 400, size: 20, targetSize: 30 }]);
    const cleared = [a,b].every((r,i) => r.metrics.every(v => v === 0) &&
        r.centre.join() === '123,-456,6' && r.score === 10 && r.masses.length === 0 &&
        JSON.stringify(r.sounds) === JSON.stringify([[i ? 2 : 0,true]]) &&
        JSON.stringify(r.cues) === '[[false,0,0,0,null,null,false,"u2",7]]');
    const sameMixed = mixed.metrics.slice(0,5).join() === '40,25,4,16,2' &&
        mixed.centre.join() === '100,200,7' && mixed.score === 25 && mixed.metrics[11] === 0 &&
        mixed.masses.join() === '4' && JSON.stringify(mixed.sounds) === '[[2,true]]' &&
        JSON.stringify(mixed.cues) === '[[true,2,25,3,100,200,true,"u2",7]]';
    const sameValid = valid.metrics.slice(0,5).join() === '60,34,4,16,2' &&
        valid.centre.join() === '200,300,7' && valid.score === 34 && valid.metrics[11] === 0 &&
        valid.masses.join() === '4' && JSON.stringify(valid.sounds) === '[[2,true]]' &&
        JSON.stringify(valid.cues) === '[[true,2,34,3,200,300,true,"u2",7]]';
    check('#309 A2-05: real unit metrics retire empty and invalid-only cells once, preserving mixed and valid metrics/cues',
        !!calc && !!recalc && cleared && sameMixed && sameValid, JSON.stringify({ a,b,mixed,valid }));
}
if (groups.on()) {
    /* #146 LM-B21, LM-B22, LM-B23, LM-B24: Rotate Map follow-target & food dedup coherence + deterministic Full Map observation & killer handoff */
    const appPpv7 = fs.readFileSync(path.join(_lmResolvePath('LMexpress'), 'engine', 'core', 'app', 'app-ppv7.js'), 'utf8').replace(/\r\n/g, '\n');
    const wcuJs = fs.readFileSync(path.join(_lmResolvePath('LMexpress'), 'engine', 'core', 'world', 'world-cell-updates.js'), 'utf8').replace(/\r\n/g, '\n');
    const followJs = fs.readFileSync(path.join(_lmResolvePath('LMexpress'), 'engine', 'core', 'spectator', 'follow-target.js'), 'utf8').replace(/\r\n/g, '\n');
    const mbObsJs = fs.readFileSync(path.join(_lmResolvePath('LMexpress'), 'engine', 'core', 'multibox', 'mb-observations.js'), 'utf8').replace(/\r\n/g, '\n');
    const mbFoodStoreJs = fs.readFileSync(path.join(_lmResolvePath('LMexpress'), 'engine', 'core', 'multibox', 'mb-food-store.js'), 'utf8').replace(/\r\n/g, '\n');
    const mbFoodFrameJs = fs.readFileSync(path.join(_lmResolvePath('LMexpress'), 'engine', 'core', 'multibox', 'mb-food-frame.js'), 'utf8').replace(/\r\n/g, '\n');
    const unitXfJs = fs.readFileSync(path.join(_lmResolvePath('LMexpress'), 'engine', 'spect', 'unit-transform.js'), 'utf8').replace(/\r\n/g, '\n');

    interface FlipCell {
        id: number; x: number; y: number; size: number; targetX: number; targetY: number; targetSize: number;
        nick?: string; color?: string; removed?: boolean; isFood?: boolean; isVirus?: boolean; isEjected?: boolean;
        invisible?: boolean; _lmMbPosDup?: boolean; _lmCanonId?: number; updateTime?: number; spectator?: number;
        _lmGen?: number; _lmRawX?: number; _lmRawY?: number; _lmFoodEnt?: unknown; _lmFoodEaten?: boolean;
    }
    const rCtxObj: Record<string, unknown> = {
        console: { log() { }, warn() { }, error() { } },
        Math, Date, Number, Object, Array, Map, Set, String, Boolean, isFinite,
        $: () => ({ is: () => false }),
        defaultmapsettings: {},
        lmMultiboxControlledPlayer: () => 1,
        lmMbSteersLiving: () => false,
        lmGhostListExpired: () => true,
        lmGhostOfName: () => -1,
        lmSrcMainFresh: () => true,
        lmSrcContributes: () => true,
        _lmMbGenCurrent: (c: FlipCell) => !(c._lmGen !== undefined && c._lmGen !== 1),
        _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
        ogario: null, legendmod: null, LM: null, spects: [] as unknown[],
        application: {
            vector: [[0, 0], [1, 0], [1, 1], [0, 1]],
            _resetRotationVectorTable() { (rLM as { vector: number[][] }).vector = [[0, 0], [1, 0], [1, 1], [0, 1]]; },
            _getRotationMatrix: (n: number) => [[false, false], [true, false], [true, true], [false, true]][n] || [false, false]
        }
    };
    const rLM: Record<string, unknown> = {
        ws: 'wss://eu.arena', _connectSeq: 1, vnr: 0, _lmCoordRev: 0,
        vector: [[0, 0], [1, 0], [1, 1], [0, 1]],
        mapMinX: -7071, mapMaxX: 7071, mapMinY: -7071, mapMaxY: 7071,
        cells: [] as FlipCell[], food: [] as FlipCell[], removedCells: [] as FlipCell[], ghostCells: [] as FlipCell[],
        indexedCells: {} as Record<number, FlipCell>, play: false, isFreeSpectate: true, isSpectateEnabled: true
    };
    rCtxObj['legendmod'] = rCtxObj['LM'] = rCtxObj['ogario'] = rLM;
    rCtxObj['window'] = rCtxObj;
    const rCtx = vm.createContext(rCtxObj);
    testHelpers.loadCoordSpaces(rCtx);
    const wcuAst = sourceAst.symbols(wcuJs, 'world-cell-updates.js');
    const ppAst = sourceAst.symbols(appPpv7, 'app-ppv7.js');
    vm.runInContext(
        'window._lmMergeDescriptors(legendmod, {' +
        ['translateX', 'translateY'].map((n) => wcuAst.symbol(n)).join(',\n') +
        '});' +
        'window._lmMergeDescriptors(application, {' +
        ['_applyAbsoluteVnr', '_retranslateAllOnFlip'].map((n) => ppAst.symbol(n)).join(',\n') +
        '});', rCtx);
    vm.runInContext(followJs, rCtx);
    vm.runInContext(mbObsJs + '\n' + mbFoodStoreJs + '\n' + mbFoodFrameJs, rCtx);
    const uxfAst = sourceAst.symbols(unitXfJs, 'unit-transform.js');
    vm.runInContext(
        'function lmTestReprojectUnit(u, oldT) { return ({' + uxfAst.symbol('_lmReproject') + '})._lmReproject.call(u, oldT); }', rCtx);

    type FollowLM = typeof rLM & {
        _lmSpecCell: { id?: number; nick?: string; anyColor?: boolean; at?: number; startedAt?: number; wait?: number; provisional?: boolean; seq?: number; x: number; y: number; mass: number; coordRev?: number; cellHist?: Record<number, { x: number; y: number }>; canonHist?: Record<number, { x: number; y: number }>; next?: { nick?: string } | null } | null;
        _lmSpecCellPick(x: number, y: number): unknown;
        _lmSpecCellPos(): { x: number; y: number; mass: number } | null;
        _lmSpecCellEaten(eid: number, eater: FlipCell, victim: FlipCell): void;
        _lmSpecCellStop(): void;
        cells: FlipCell[]; food: FlipCell[]; indexedCells: Record<number, FlipCell>; _lmCoordRev: number; vnr: number;
    };
    const flm = rLM as FollowLM;
    const fApp = rCtxObj['application'] as { _applyAbsoluteVnr(n: number): boolean };
    const mkCell = (o: Partial<FlipCell> & { id: number; x: number; y: number; size: number }): FlipCell =>
        Object.assign({ targetX: o.x, targetY: o.y, targetSize: o.size, nick: 'Target', color: '#f00', removed: false, isFood: false, isVirus: false, isEjected: false }, o);

    /* LM-B21: Rotate Map flips cellHist/canonHist & pending handoff atomically; returning cell keeps identity */
    {
        const c10 = mkCell({ id: 10, _lmCanonId: 77, x: 4000, y: 0, size: 100 });
        flm.cells = [c10]; flm.indexedCells = { 10: c10 };
        flm._lmSpecCellPick(4000, 0);
        const pos1 = flm._lmSpecCellPos();
        flm.cells = [];
        fApp._applyAbsoluteVnr(1);
        const c10Flipped = mkCell({ id: 10, _lmCanonId: 77, x: -4000, y: 0, size: 100 });
        flm.cells = [c10Flipped]; flm.indexedCells = { 10: c10Flipped };
        const pos2 = flm._lmSpecCellPos();
        const flippedX = pos2 ? pos2.x : NaN;
        const flippedHistX = flm._lmSpecCell && flm._lmSpecCell.cellHist && flm._lmSpecCell.cellHist[10] ? flm._lmSpecCell.cellHist[10].x : NaN;
        const flippedMass = pos2 ? pos2.mass : -1;
        fApp._applyAbsoluteVnr(0);
        check('rotate/follow LM-B21: Rotate Map flips cellHist/canonHist cleanly so returning tracked cell keeps match',
            !!pos1 && flm._lmCoordRev >= 1 && !!pos2 && Math.abs(flippedX + 4000) < 1 && Math.abs(flippedHistX + 4000) < 1 && flippedMass === 100,
            JSON.stringify({ flippedX, flippedHistX, flippedMass, rev: flm._lmCoordRev }));

        /* a piece known only by its history (out of view one frame) comes back after the flip: its history was
         * flipped with it, so it is his again (before the fix its pre-flip spot was 8000 away: dropped) */
        flm._lmSpecCellStop();
        const p10 = mkCell({ id: 10, x: 4000, y: 0, size: 100 }), p11 = mkCell({ id: 11, x: 4300, y: 0, size: 100 });
        flm.cells = [p10, p11]; flm.indexedCells = { 10: p10, 11: p11 };
        const rec = (flm as unknown as { _lmSpecCellOf(c: FlipCell): { cellIds: Record<number, number>; cellMass: Record<number, number>; obsMass: Record<string, number>; cellHist: Record<number, unknown> } })._lmSpecCellOf(p10);
        rec.cellIds[11] = 1; rec.cellMass[11] = 100; rec.obsMass['i:11'] = 100;
        rec.cellHist[11] = { t: Date.now(), misses: 0, x: 4300, y: 0, size: 100, mass: 100 };
        flm._lmSpecCell = rec as unknown as FollowLM['_lmSpecCell'];
        flm.cells = [p11]; flm.indexedCells = { 11: p11 };
        flm._lmSpecCellPos();
        fApp._applyAbsoluteVnr(1);
        const p10f = mkCell({ id: 10, x: -4000, y: 0, size: 100 }), p11f = mkCell({ id: 11, x: -4300, y: 0, size: 100 });
        flm.cells = [p10f, p11f]; flm.indexedCells = { 10: p10f, 11: p11f };
        const posBack = flm._lmSpecCellPos();
        const keptPiece = !!(flm._lmSpecCell && (flm._lmSpecCell as unknown as { cellIds: Record<number, number> }).cellIds[10]);
        /* read before the flip back (the result is the follow record, which the flip back moves) */
        const backX = posBack ? posBack.x : NaN;
        fApp._applyAbsoluteVnr(0);
        check('rotate/follow LM-B21: a piece known only by its history comes back after the flip and stays his',
            keptPiece && Math.abs(backX + 4150) < 1, JSON.stringify({ keptPiece, backX }));
    }

    /* LM-B23: stale hidden duplicate vs fresh visible observation sharing _lmCanonId in both array orders */
    {
        flm._lmSpecCellStop();
        const fresh = mkCell({ id: 102, _lmCanonId: 88, x: 1000, y: 0, size: 80, invisible: false, updateTime: 500 });
        const stale = mkCell({ id: 101, _lmCanonId: 88, x: 3000, y: 0, size: 100, invisible: true, _lmMbPosDup: true, updateTime: 100 });
        const runOrder = (arr: FlipCell[]) => {
            flm._lmSpecCellStop();
            flm.cells = arr; flm.indexedCells = { 101: stale, 102: fresh };
            flm._lmSpecCellPick(1000, 0);
            const res = flm._lmSpecCellPos();
            return res ? res.x + '/' + res.mass : 'null';
        };
        flm.cells = [stale]; flm.indexedCells = { 101: stale };
        const pickHidden = flm._lmSpecCellPick(3000, 0);
        const a1 = runOrder([stale, fresh]), a2 = runOrder([fresh, stale]);
        check('follow LM-B23: stale invisible Full Map duplicate ignored on click and yields identical centroid/mass regardless of array order',
            pickHidden === null && a1 === '1000/64' && a2 === '1000/64', JSON.stringify({ pickHidden, a1, a2 }));

        /* the followed copy is hidden behind its drawn twin with no canonical id (moving between overlapping
         * tiles): the twin (_lmMbTwin, the hide step's link) carries the follow; it held the spot and stopped */
        flm._lmSpecCellStop();
        const ownA = mkCell({ id: 401, x: 1000, y: 0, size: 100 });
        flm.cells = [ownA]; flm.indexedCells = { 401: ownA };
        flm._lmSpecCellPick(1000, 0);
        flm._lmSpecCellPos();
        const twinB = mkCell({ id: 402, x: 1100, y: 0, size: 100 });
        Object.assign(ownA, { invisible: true, _lmMbPosDup: true, _lmMbTwin: twinB, x: 1050 });
        flm.cells = [ownA, twinB]; flm.indexedCells = { 401: ownA, 402: twinB };
        const viaTwin = flm._lmSpecCellPos();
        check('follow LM-B23: a followed copy hidden behind its drawn twin with no canonical id: the twin carries the follow',
            !!viaTwin && viaTwin.x === 1100 && !!(flm._lmSpecCell as unknown as { cellIds: Record<number, number> }).cellIds[402],
            JSON.stringify({ viaTwin }));
    }

    /* LM-B24: hidden Full Map duplicate does not suppress killer-follow handoff */
    {
        flm._lmSpecCellStop();
        const victim = mkCell({ id: 201, _lmCanonId: 99, x: 200, y: 0, size: 90, invisible: false });
        const dup = mkCell({ id: 202, _lmCanonId: 99, x: 200, y: 0, size: 90, invisible: true, _lmMbPosDup: true });
        const eater = mkCell({ id: 500, _lmCanonId: 555, nick: 'Eater', color: '#0f0', x: 500, y: 0, size: 140 });
        flm.cells = [victim, dup, eater]; flm.indexedCells = { 201: victim, 202: dup, 500: eater };
        flm._lmSpecCellPick(200, 0);
        flm._lmSpecCellPos();
        /* the main socket's eat record of its hidden copy is the cell's death (only the main world update
         * reports eats): the copy a tile still draws under the same canonical id is late, it does not keep
         * the follow on the dead cell nor cancel the pass to the eater */
        flm._lmSpecCellEaten(500, eater, dup);
        const armedHidden = !!(flm._lmSpecCell && flm._lmSpecCell.next && flm._lmSpecCell.next.nick === 'Eater');
        const passedOverLate = flm._lmSpecCellPos();
        const lateOk = armedHidden && !!passedOverLate && passedOverLate.x === 500;
        /* Physical victim eaten while hidden duplicate still in cells must arm handoff */
        flm._lmSpecCellStop();
        victim.removed = false;
        flm.cells = [victim, dup, eater]; flm.indexedCells = { 201: victim, 202: dup, 500: eater };
        flm._lmSpecCellPick(200, 0);
        flm._lmSpecCellPos();
        victim.removed = true;
        flm._lmSpecCellEaten(500, eater, victim);
        const armed = !!(flm._lmSpecCell && flm._lmSpecCell.next && flm._lmSpecCell.next.nick === 'Eater');
        flm.cells = [eater]; flm.indexedCells = { 500: eater };
        const handed = flm._lmSpecCellPos();
        const picked = {
            lateOk, armedHidden, passedOverLate, armed, handed, nextNick: flm._lmSpecCell && (flm._lmSpecCell as { nick?: string }).nick
        };
        check('follow LM-B24: an eaten hidden copy passes the follow to the eater over its late canonical copy; physical death with lingering duplicate transfers follow to eater',
            lateOk && armed && !!handed && flm._lmSpecCell!.x === 500 && flm._lmSpecCell !== null,
            JSON.stringify(picked));

        /* no canonical id, an account id: the tile's copy linked to the eaten main cell (_lmMbTwin) is shown
         * for a tick after the eat: it is the dead cell, not him (accepted by its account id it cancelled the pass) */
        flm._lmSpecCellStop();
        const vMain = Object.assign(mkCell({ id: 301, x: 200, y: 0, size: 90 }), { accID: 42 });
        const vTile = Object.assign(mkCell({ id: 302, x: 205, y: 0, size: 90, invisible: true, _lmMbPosDup: true }), { accID: 42, _lmMbTwin: vMain });
        flm.cells = [vMain, vTile, eater]; flm.indexedCells = { 301: vMain, 302: vTile, 500: eater };
        flm._lmSpecCellPick(200, 0);
        flm._lmSpecCellPos();
        flm._lmSpecCellEaten(500, eater, vMain);
        const armedAcc = !!(flm._lmSpecCell && flm._lmSpecCell.next);
        vMain.removed = true;
        Object.assign(vTile, { invisible: false, _lmMbPosDup: false, _lmMbTwin: null });
        flm.cells = [vTile, eater]; flm.indexedCells = { 302: vTile, 500: eater };
        const afterLate = flm._lmSpecCellPos();
        check('follow LM-B24: a tile\'s late copy of the eaten cell (same account, Full Map twin) does not cancel the pass to the eater',
            armedAcc && !!afterLate && afterLate.x === 500, JSON.stringify({ armedAcc, afterLate }));

        /* RA-07-01: direct & inverse twin edges + survivor/merge late-twin retirement (#146 PR #163 + Agent 2) */
        for (const [kind, expected] of [
            ['direct', true], ['inverse', true], ['direct-order', true], ['inverse-order', true],
            ['canonical', true], ['partial-account', true], ['known-account', true],
            ['stale-origin', false], ['stale-representative', false], ['ambiguous-origin', false],
            ['ambiguous-representative', false], ['conflict-account', false], ['conflict-canon', false],
            ['unlinked', false], ['replaced-index', false]
        ] as const) {
            flm._lmSpecCellStop();
            const origin = Object.assign(mkCell({ id: 401, x: 200, y: 0, size: 90, invisible: true, _lmMbPosDup: true, _lmGen: 1 }),
                { _lmMbTwin: null as FlipCell | null, _lmMbAmb: false, accID: 0 });
            const drawn = Object.assign(mkCell({ id: 402, x: 205, y: 0, size: 90, _lmGen: 1 }),
                { _lmMbTwin: null as FlipCell | null, _lmMbAmb: false, accID: 0 });
            if (kind.startsWith('inverse')) drawn._lmMbTwin = origin;
            else origin._lmMbTwin = drawn;
            if (kind === 'canonical') origin._lmCanonId = drawn._lmCanonId = 99;
            if (kind === 'partial-account') drawn.accID = 42;
            if (kind === 'known-account') origin.accID = drawn.accID = 42;
            if (kind === 'conflict-account') { origin.accID = 11; drawn.accID = 42; }
            if (kind === 'conflict-canon') { origin._lmCanonId = 97; drawn._lmCanonId = 98; }
            flm.cells = kind.endsWith('-order') ? [eater, drawn, origin] : [origin, drawn, eater];
            flm.indexedCells = { 401: origin, 402: drawn, 500: eater };
            flm._lmSpecCellPick(205, 0);
            if (kind === 'stale-origin') origin._lmGen = 0;
            if (kind === 'stale-representative') drawn._lmGen = 0;
            if (kind === 'ambiguous-origin') origin._lmMbAmb = true;
            if (kind === 'ambiguous-representative') drawn._lmMbAmb = true;
            if (kind === 'unlinked') origin._lmMbTwin = null;
            if (kind === 'replaced-index') flm.indexedCells[402] = mkCell({ id: 402, x: 6000, y: 0, size: 90, _lmGen: 1 });
            flm._lmSpecCellEaten(500, eater, origin);
            const next = !!(flm._lmSpecCell && flm._lmSpecCell.next && flm._lmSpecCell.next.nick === 'Eater');
            origin.removed = true;
            flm.cells = [drawn, eater]; flm.indexedCells = { 402: drawn, 500: eater };
            const pos = flm._lmSpecCellPos();
            check('RA-07-01 noncanonical victim evidence: ' + kind,
                next === expected && (!expected || (!!pos && pos.x === 500)), JSON.stringify({ next, pos }));
        }
        for (const kind of ['survivor-direct', 'survivor-inverse', 'survivor-canonical', 'merge-direct', 'merge-inverse', 'merge-canonical'] as const) {
            flm._lmSpecCellStop();
            const merge = kind.startsWith('merge');
            const origin = Object.assign(mkCell({ id: 411, x: 200, y: 0, size: 90, invisible: true, _lmMbPosDup: true, _lmGen: 1 }), { accID: 42, _lmMbTwin: null as FlipCell | null });
            const drawn = Object.assign(mkCell({ id: 412, x: 205, y: 0, size: 90, _lmGen: 1 }), { accID: 42, _lmMbTwin: null as FlipCell | null });
            const survivor = Object.assign(mkCell({ id: 413, x: 400, y: 0, size: merge ? 140 : 90, _lmGen: 1 }), { accID: 42 });
            if (kind.endsWith('inverse')) drawn._lmMbTwin = origin;
            else origin._lmMbTwin = drawn;
            if (kind.endsWith('canonical')) origin._lmCanonId = drawn._lmCanonId = 100;
            flm.cells = [origin, drawn, survivor, eater]; flm.indexedCells = { 411: origin, 412: drawn, 413: survivor, 500: eater };
            flm._lmSpecCellPick(205, 0); flm._lmSpecCellPos();
            flm._lmSpecCellEaten(merge ? 413 : 500, merge ? survivor : eater, origin);
            origin.removed = true; (drawn as { _lmMbTwin: unknown })._lmMbTwin = null;
            flm.cells = [drawn, survivor, eater]; flm.indexedCells = { 412: drawn, 413: survivor, 500: eater };
            const after = flm._lmSpecCellPos();
            const correct = !!after && after.x === 400 && after.mass === (merge ? 196 : 81) && !flm._lmSpecCell?.next;
            flm._lmSpecCellEaten(500, eater, drawn);
            const repeated = flm._lmSpecCellPos();
            flm._lmSpecCellEaten(500, eater, survivor); survivor.removed = true;
            flm.cells = [drawn, eater]; flm.indexedCells = { 412: drawn, 500: eater };
            const last = flm._lmSpecCellPos();
            check('RA-07-01 late duplicate mass and next distinct eat: ' + kind,
                correct && !!repeated && repeated.mass === (merge ? 196 : 81) && !!last && last.x === 500,
                JSON.stringify({ correct, repeated, last }));
        }

        /* B23/B24-R1: Watch killer exact-ID acquisition resolves visible canonical twin when indexed cell is hidden/duplicate */
        flm._lmSpecCellStop();
        const hidKiller = mkCell({ id: 100, _lmCanonId: 10, nick: 'Killer', color: '#f00', x: 9999, y: 9999, size: 120, invisible: true, _lmMbPosDup: true });
        const visTwin = mkCell({ id: 200, _lmCanonId: 10, nick: 'Killer', color: '#f00', x: 750, y: -250, size: 120, invisible: false });
        flm.cells = [hidKiller, visTwin];
        flm.indexedCells = { 100: hidKiller, 200: visTwin };
        flm._lmSpecCell = { id: 100, nick: 'Killer', anyColor: true, x: 0, y: 0, mass: 100, at: 1000, startedAt: 1000, wait: 4000, provisional: false, seq: 1 };
        const acqPos = flm._lmSpecCellPos();
        check('follow LM-B23/B24-R1: Watch killer resolves visible canonical twin when exact indexed cell is hidden/duplicate',
            !!acqPos && acqPos.x === 750 && acqPos.y === -250 && !!flm._lmSpecCell && flm._lmSpecCell.id === 0,
            JSON.stringify({ acqPos, rec: flm._lmSpecCell }));
        /* no canonical id (only skin variants give one): the drawn twin the hide step linked to the hidden
         * killer cell (_lmMbTwin) is acquired; an unrelated visible cell of the same nick is not */
        flm._lmSpecCellStop();
        const hidK2 = mkCell({ id: 110, nick: 'Killer', color: '#f00', x: 9999, y: 9999, size: 120, invisible: true, _lmMbPosDup: true });
        const visK2 = mkCell({ id: 210, nick: 'Killer', color: '#f00', x: 640, y: 80, size: 120 });
        const other = mkCell({ id: 310, nick: 'Killer', color: '#f00', x: -900, y: 0, size: 300 });
        Object.assign(hidK2, { _lmMbTwin: visK2 });
        flm.cells = [other, hidK2, visK2];
        flm.indexedCells = { 110: hidK2, 210: visK2, 310: other };
        flm._lmSpecCell = { id: 110, nick: 'Killer', anyColor: true, x: 0, y: 0, mass: 100, at: Date.now(), startedAt: Date.now(), wait: 4000, provisional: false, seq: 1 };
        const acqTwin = flm._lmSpecCellPos();
        check('follow LM-B23/B24-R1: Watch killer acquires the drawn Full Map twin of its hidden cell without a canonical id',
            !!acqTwin && acqTwin.x === 640 && acqTwin.y === 80, JSON.stringify({ acqTwin }));
    }

    /* LM-B22: Rotate Map + inter-frame incoming food packet & eat never corrupts flipped pellet identity */
    {
        const fn = rCtx as unknown as {
            lmObsResetAll(): void; lmObsTrack(c: FlipCell, s: number): void; lmFoodAdd(c: FlipCell): void;
            lmFoodRemove(c: FlipCell, eaten?: boolean): void; lmFoodDrawList(): FlipCell[] | null;
        };
        fn.lmObsResetAll();
        const pelA = mkCell({ id: 1, x: 4000, y: 0, size: 10, isFood: true });
        const pelS = mkCell({ id: 2, x: 0, y: 2000, size: 10, isFood: true, spectator: 1, _lmGen: 1 });
        (rCtxObj['spects'] as unknown[]).push({ number: 1, connectionGeneration: 1, getX: (x: number) => flm.vnr === 1 ? -x : x, getY: (y: number) => y, _lmFeedOk: () => true });
        flm.cells = [pelA, pelS]; flm.food = [pelA]; flm.indexedCells = { 1: pelA, 2: pelS };
        fn.lmObsTrack(pelA, 0); fn.lmObsTrack(pelS, 1);
        fn.lmFoodAdd(pelA); fn.lmFoodAdd(pelS);
        /* Horizontal Rotate Map before any lmFoodDrawList/lmFoodFrame */
        fApp._applyAbsoluteVnr(1);
        /* Inter-frame incoming pellet B at +4000 (the old coordinate A just left), then eat B */
        /* B is a Full Map tile's pellet (another source: the only kind the dedup merges with A); two pellets of
         * the main socket are never merged, so a main-socket B proved nothing (it passed before the fix) */
        const pelB = mkCell({ id: 3, x: 4000, y: 0, size: 10, isFood: true, spectator: 1, _lmGen: 1 });
        flm.cells.push(pelB); flm.indexedCells[3] = pelB;
        fn.lmObsTrack(pelB, 1);
        fn.lmFoodAdd(pelB);
        const sharedEnt = !!pelB._lmFoodEnt && pelB._lmFoodEnt === pelA._lmFoodEnt;
        fn.lmFoodRemove(pelB, true);
        const list = fn.lmFoodDrawList() || [];
        check('food/rotate LM-B22: inter-frame pellet arriving and eaten at old position after flip leaves flipped pellet A alive and listed',
            !sharedEnt && !pelA._lmFoodEaten && !!pelA._lmFoodEnt && list.includes(pelA) && Math.abs(pelA.x + 4000) < 1,
            JSON.stringify({ sharedEnt, eatenA: !!pelA._lmFoodEaten, entA: !!pelA._lmFoodEnt, inList: list.includes(pelA), ax: pelA.x }));
        fApp._applyAbsoluteVnr(0);
    }
    /* Rotate Map with a Full Map tile open: our own ping and wave (sendTeamPing / sendTeamWave, our frame) turn with
     * the map and the tile's placed cells; a teammate's ping, wave and position (the team's frame, the one we turn
     * into) stay where the teammate marked them; turning back restores ours */
    {
        const tApp = rCtxObj['application'] as { teamPlayers?: { x: number; y: number }[] };
        const tLm = rLM as { _lmPings?: { x: number; y: number; own?: boolean }[]; Waves?: { x: number; y: number; sender: string }[] };
        tApp.teamPlayers = [{ x: 1500, y: -800 }];
        tLm._lmPings = [{ x: 2000, y: 300, own: true }, { x: 2000, y: 300 }];
        tLm.Waves = [{ x: -900, y: 50, sender: 'wave:self' }, { x: -900, y: 50, sender: 'wave:a:7' }];
        (rCtxObj['spects'] as unknown[]).push({ number: 2, connectionGeneration: 1, mapOffsetFixed: true, playerX: 3000, playerY: 100 });
        const tileCell = mkCell({ id: 50, x: 3000, y: 100, size: 50, spectator: 2, _lmGen: 1 });
        flm.cells = [tileCell]; flm.indexedCells = { 50: tileCell };
        fApp._applyAbsoluteVnr(1);
        const ownPing = tLm._lmPings[0]!.x, matePing = tLm._lmPings[1]!.x, ownWave = tLm.Waves[0]!.x, mateWave = tLm.Waves[1]!.x;
        const mate = tApp.teamPlayers[0]!.x, tile = tileCell.x;
        fApp._applyAbsoluteVnr(0);
        const back = tLm._lmPings[0]!.x === 2000 && tLm.Waves[0]!.x === -900 && tLm._lmPings[1]!.x === 2000 && tileCell.x === 3000;
        tLm._lmPings = []; tLm.Waves = []; tApp.teamPlayers = [];
        (rCtxObj['spects'] as unknown[]).pop();
        flm.cells = []; flm.indexedCells = {};
        check('Rotate Map with Full Map: own ping and wave turn with the map and the tile cells, a teammate\'s ping, wave and position stay in the team frame',
            ownPing === -2000 && matePing === 2000 && ownWave === 900 && mateWave === -900 && mate === 1500 && tile === -3000 && back,
            JSON.stringify({ ownPing, matePing, ownWave, mateWave, mate, tile, back }));
    }
    /* RA-06-01: actual food store, feed eligibility and orientation state, without a render
     * between demotion and eat. Positive controls preserve valid local/duplicate eats. */
    {
        rCtxObj['performance'] = { now: () => 1000 };
        vm.runInContext('var lmRA06OriMethods = {' +
            ['_lmOriSet', '_lmFeedOk'].map(n => uxfAst.symbol(n)).join(',\n') + '};', rCtx);
        const rows = vm.runInContext(`
(function () {
    const LM = window.legendmod, results = [];
    for (const mode of ['demotion', 'quarantine', 'dead', 'staleActor', 'stalePeer', 'validEat', 'recovery', 'mainEats', 'staleVerified', 'threeSources', 'revAndDemote']) {
        lmObsResetAll();
        LM._lmCoordRev = 0;
        const sp = Object.assign({
            number: 1, connectionGeneration: 1, integrity: true, mapOffsetFixed: true, _lmOri: 'VERIFIED',
            _lmTileQuarantined() { return !!this.quarantined; }, getX: x => x, getY: y => y
        }, lmRA06OriMethods);
        const sp2 = Object.assign({}, sp, { number: 2 });
        window.spects = [sp, sp2];
        const make = (id, src) => ({ id, x: 1000, y: 2000, targetX: 1000, targetY: 2000, size: 10, targetSize: 10, isFood: true, removed: false, spectator: src, _lmGen: 1 });
        const a = make(1, 0), b = make(2, 1), c = make(3, 2);
        LM.food = [a]; LM.cells = [a, b]; LM.indexedCells = {1:a, 2:b};
        const observations = [a,b];
        if (mode === 'threeSources') { observations.push(c); LM.cells.push(c); LM.indexedCells[3] = c; }
        for (const cell of observations) { lmObsTrack(cell, cell.spectator); lmFoodAdd(cell); }
        const linked = !!a._lmFoodEnt && a._lmFoodEnt === b._lmFoodEnt;
        if (mode === 'demotion' || mode === 'recovery' || mode === 'threeSources') sp._lmOriSet('CONFLICTED');
        if (mode === 'quarantine' || mode === 'revAndDemote') sp.quarantined = true;
        if (mode === 'revAndDemote') LM._lmCoordRev++;
        if (mode === 'dead') { sp.player = true; sp.active = false; }
        if (mode === 'staleActor' || mode === 'stalePeer') sp.connectionGeneration = 2;
        if (mode === 'recovery') {
            sp._lmOriSet('VERIFIED'); lmFoodDrawList();
            const restored = !!b._lmFoodEnt && a._lmFoodEnt === b._lmFoodEnt;
            b.removed = true; lmFoodRemove(b, true); lmObsUntrack(b);
            results.push({name:mode, pass:linked && restored && !!a._lmFoodEaten && !b._lmFoodEnt, detail:JSON.stringify({linked, restored, eaten:!!a._lmFoodEaten})});
            continue;
        }
        if (mode === 'staleVerified') {
            const prior = lmSrcContributes; lmSrcContributes = () => false;
            lmFoodDrawList(); lmSrcContributes = prior;
        }
        const actor = mode === 'mainEats' || mode === 'stalePeer' ? a : mode === 'threeSources' ? c : b;
        /* removeCell marks the local victim removed and leaves LM.food before the store step. */
        actor.removed = true; if (actor === a) LM.food = [];
        lmFoodRemove(actor, true); lmObsUntrack(actor);
        const mainEaten = !!a._lmFoodEaten, peerEaten = !!b._lmFoodEaten;
        const expected = mode === 'validEat' || mode === 'staleVerified' || mode === 'threeSources'
            ? mainEaten && (mode !== 'threeSources' || !peerEaten)
            : mode === 'mainEats' ? peerEaten : !mainEaten && !peerEaten;
        results.push({name:mode, pass:linked && expected && !actor._lmFoodEnt, detail:JSON.stringify({linked, mainEaten, peerEaten, detached:!actor._lmFoodEnt})});
    }
    lmObsResetAll(); window.spects = []; LM.food = []; LM.cells = []; LM.indexedCells = {};
    return results;
})()`, rCtx) as Array<{ name: string; pass: boolean; detail: string }>;
        for (const row of rows) check('RA-06-01 food ' + row.name, row.pass, row.detail);

        /* Coordinator 7555617896 + RA-06-01-R1: last-spectator eat suppression & _lmFoodBox.rev bump,
         * non-eaten leave fast path restoration, and no-frame recovery eat propagation in both directions */
        const r1Rows = vm.runInContext(`
(function () {
    const LM = window.legendmod, results = [];
    const mkSp = (num) => Object.assign({
        number: num, connectionGeneration: 1, integrity: true, mapOffsetFixed: true, _lmOri: 'VERIFIED',
        _lmTileQuarantined() { return false; }, getX: x => x, getY: y => y
    }, lmRA06OriMethods);
    const mk = (id, src) => ({ id, x: 1000, y: 2000, targetX: 1000, targetY: 2000, size: 10, targetSize: 10, isFood: true, removed: false, spectator: src, _lmGen: 1 });

    /* 7555617896: eat last spectator pellet -> _lmFood.on === false, main suppressed via lmFoodDrawList, drop restores fast path */
    lmObsResetAll();
    const sp1 = mkSp(1); window.spects = [sp1];
    const a = mk(1, 0), b = mk(2, 1);
    LM.food = [a]; LM.cells = [a, b]; LM.indexedCells = { 1: a, 2: b };
    lmObsTrack(a, 0); lmObsTrack(b, 1); lmFoodAdd(a); lmFoodAdd(b);
    const rev0 = _lmFoodBox.rev;
    b.removed = true; lmFoodRemove(b, true); lmObsUntrack(b);
    const listSuppressed = lmFoodDrawList();
    const rev1 = _lmFoodBox.rev;
    const eatSuppresses = !_lmFood.on && !!a._lmFoodEaten && LM.food.length === 1 && rev1 > rev0 &&
        listSuppressed !== LM.food && listSuppressed.length === 0;
    a.removed = true; LM.food = []; lmFoodBoxDrop(LM.food, a);
    const rev2 = _lmFoodBox.rev;
    const dropRestores = lmFoodDrawList() === LM.food && rev2 > rev1;
    results.push({ name: '7555617896-list-off', pass: eatSuppresses && dropRestores, detail: JSON.stringify({ eatSuppresses, dropRestores, rev0, rev1, rev2 }) });

    /* 7555617896: non-eaten leave keeps fast LM.food path */
    lmObsResetAll();
    window.spects = [mkSp(1)];
    const a2 = mk(1, 0), b2 = mk(2, 1);
    LM.food = [a2]; LM.cells = [a2, b2]; LM.indexedCells = { 1: a2, 2: b2 };
    lmObsTrack(a2, 0); lmObsTrack(b2, 1); lmFoodAdd(a2); lmFoodAdd(b2);
    lmFoodRemove(b2, false); lmObsUntrack(b2);
    results.push({ name: '7555617896-non-eaten-leave', pass: !_lmFood.on && lmFoodDrawList() === LM.food, detail: 'len=' + lmFoodDrawList().length });

    /* RA-06-01-R1: no-frame recovery (no lmFoodDrawList before eat) in both directions (tileEats & mainEats) */
    for (const dir of ['tileEats', 'mainEats']) {
        lmObsResetAll();
        const s1 = mkSp(1); window.spects = [s1];
        const ma = mk(1, 0), tb = mk(2, 1);
        LM.food = [ma]; LM.cells = [ma, tb]; LM.indexedCells = { 1: ma, 2: tb };
        lmObsTrack(ma, 0); lmObsTrack(tb, 1); lmFoodAdd(ma); lmFoodAdd(tb);
        s1._lmOriSet('CONFLICTED'); lmFoodSyncSource(1);
        const detachedWithIndex = tb._lmFoodEnt === null && !!tb._lmObsSet;
        s1._lmOriSet('VERIFIED');
        if (dir === 'tileEats') {
            tb.removed = true; lmFoodRemove(tb, true); lmObsUntrack(tb);
            results.push({ name: 'RA-06-01-R1-' + dir, pass: detachedWithIndex && !!ma._lmFoodEaten && !lmFoodDrawList().includes(ma), detail: JSON.stringify({ detachedWithIndex, eaten: !!ma._lmFoodEaten }) });
        } else {
            ma.removed = true; LM.food = []; lmFoodRemove(ma, true); lmObsUntrack(ma);
            results.push({ name: 'RA-06-01-R1-' + dir, pass: detachedWithIndex && !!tb._lmFoodEaten && !lmFoodDrawList().includes(tb), detail: JSON.stringify({ detachedWithIndex, eaten: !!tb._lmFoodEaten }) });
        }
    }
    lmObsResetAll(); window.spects = []; LM.food = []; LM.cells = []; LM.indexedCells = {};
    return results;
})()`, rCtx) as Array<{ name: string; pass: boolean; detail: string }>;
        for (const row of r1Rows) check(row.name, row.pass, row.detail);

        /* Agent 3: Full Map food render cache invalidation (_lmFoodPrep & drawCachedFood skipping _lmFoodEaten) */
        {
            const f2dSrc = fs.readFileSync(path.join(_lmResolvePath('LMexpress'), 'engine/core/render/render-2d-borders-food.js'), 'utf8');
            const fpixSrc = fs.readFileSync(path.join(_lmResolvePath('LMexpress'), 'engine/core/render/render-pixi-land-pack.js'), 'utf8');
            const fAst2d = sourceAst.symbols(f2dSrc, 'render-2d-borders-food.js');
            const fAstPx = sourceAst.symbols(fpixSrc, 'render-pixi-land-pack.js');
            const fCtx: Record<string, unknown> = {
                console: { log() { }, warn() { } },
                Math, Float32Array, Uint32Array, WeakMap,
                _lmFoodBox: { rev: 1 },
                _lmFood: { on: true, list: [] as unknown[], drawRev: 1 },
                LM_FOOD_TOL: 20,
                LM: { food: [] as unknown[], viewX: 0, viewY: 0 },
                defaultmapsettings: { rainbowFood: false },
                defaultSettings: { foodSize: 1, foodColor: '#FF0000' },
                _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
                drawRender: {}
            };
            fCtx['window'] = fCtx;
            vm.createContext(fCtx);
            const prepBlock = fAstPx.symbol('_lmFoodPrep') + ',\n' + fAstPx.symbol('_lmFoodFlat') + ',\n' + fAst2d.symbol('drawCachedFood');
            const dr = vm.runInContext('const _lmFoodPrepMeta = new WeakMap();\n({' + prepBlock + '})', fCtx) as Record<string, unknown> & {
                _lmFoodPrep(l: unknown[]): { n: number; ver: number } | null;
                drawCachedFood(ctx: unknown, food: unknown[], scale: number): void;
            };
            Object.assign(dr, { scale: 1, camX: 0, camY: 0, canvasWidth: 1000, canvasHeight: 1000, _lmFoodRGB: () => 0xff0000ff, _lmFoodIdxColor: () => 0xff0000ff });
            const pAlive = { x: 10, y: 10, size: 10, color: '#ff0000' };
            const pEaten = { x: 20, y: 20, size: 10, color: '#ff0000', _lmFoodEaten: true };
            const listA = [pAlive, pEaten];
            (fCtx['_lmFood'] as { list: unknown[] }).list = listA;
            const t1 = dr._lmFoodPrep(listA);
            const v1 = t1 ? t1.ver : 0;
            const n1 = t1 ? t1.n : -1;
            const listB = [pAlive];
            (fCtx['_lmFood'] as { list: unknown[] }).list = listB;
            const t2 = dr._lmFoodPrep(listB);
            const v2 = t2 ? t2.ver : 0;
            (fCtx['_lmFood'] as { on: boolean }).on = false;
            const t3 = dr._lmFoodPrep(listB);
            const v3 = t3 ? t3.ver : 0;
            (fCtx['_lmFood'] as { drawRev: number }).drawRev = 2;
            const t4 = dr._lmFoodPrep(listB);
            const v4Ver = t4 ? t4.ver : 0;
            let moves = 0, arcs = 0;
            const ctx2d = { save() { }, restore() { }, beginPath() { }, moveTo() { moves++; }, lineTo() { }, arc() { arcs++; }, stroke() { }, fill() { } };
            dr.drawCachedFood(ctx2d, listA, 1);
            const monoSkips = moves === 1;
            (fCtx['defaultmapsettings'] as { rainbowFood: boolean }).rainbowFood = true;
            moves = 0; arcs = 0;
            dr.drawCachedFood(ctx2d, listA, 1);
            const rbSkips = arcs === 1;
            check('#146 Coordinator/Agent3 food render cache invalidation: _lmFoodPrep excludes _lmFoodEaten & bumps ver on fallback list/on/drawRev changes; drawCachedFood skips _lmFoodEaten',
                n1 === 1 && v1 > 0 && v2 > v1 && v3 > v2 && v4Ver > v3 && monoSkips && rbSkips,
                JSON.stringify({ n1, v1, v2, v3, v4Ver, monoSkips, rbSkips }));
        }
    }
    /* RA-06-02: real packed views, real affine coordinate functions and actual held-to-step
     * placement. The plain-point B48 check alone never exercised the angular slots. */
    {
        rCtxObj['drawRender'] = { scale: .061, _jellyFrameId: 2 };
        rCtxObj['defaultSettings'] = { virusSpikesSize: 6 };
        vm.runInContext('function ogarbasicassembly() {}', rCtx);
        const readEngine = (relative: string): string => fs.readFileSync(path.join(_lmResolvePath('LMexpress'), 'engine', relative), 'utf8');
        vm.runInContext(readEngine('spect/coords.js') + '\n' + readEngine('core/world/cell-jelly.js'), rCtx);
        const wsAst = sourceAst.symbols(readEngine('core/world/world-state.js'), 'world-state.js');
        vm.runInContext('window._lmMergeDescriptors(legendmod, {' +
            ['prepareJellyCells', 'holdJellyCells', 'jellyInView'].map(n => wsAst.symbol(n)).join(',\n') + '});', rCtx);
        const rows = vm.runInContext(`
(function () {
    const LM = window.legendmod, results = [];
    const old = {ok:true,same:false,cx:0,cy:0,sx:1,sy:1,dx:0,dy:0,kx:1,ky:1,mx:0,my:0,mkx:1,mky:1};
    const close = (a,b) => Math.abs(a-b) < 1e-6;
    const snapshot = c => c.points.map((p,i) => [p.x,p.y,p.rl,c.pointsVel[i]]);
    const same = (p,q) => close(p[0],q[0]) && close(p[1],q[1]) && p[2]===q[2] && p[3]===q[3];
    const make = (n, kind) => {
        const c = Object.assign(new ogarbasicassembly(), {id:10,x:1000,y:200,targetX:1000,targetY:200,_lmRawX:1000,_lmRawY:200,_lmGen:kind==='stale'?0:1,points:[],pointsVel:[],size:100,isVirus:kind==='virus',_lmJellyCX:1000,_lmJellyCY:200});
        const buf = c.jellyFit(n);
        for (let i=0;i<n;i++) { buf[i*3+2]=60+i; if (kind!=='liquid') c.pointsVel.push(i+.25); }
        c.placeJellyPoints(c.x,c.y); return c;
    };
    for (const [name,n,kx,ky,kind] of [
        ['x even',6,-1,1,'jelly'],['y odd',5,1,-1,'jelly'],['xy even',6,-1,-1,'jelly'],
        ['x odd',5,-1,1,'jelly'],['scale',6,.8,1.3,'jelly'],['translation',6,1,1,'jelly'],
        ['liquid',6,-1,1,'liquid'],['stale',6,-1,1,'stale'],['virus',100,-1,-1,'virus']
    ]) {
        const c = make(n,kind);
        drawRender.scale = (n+.1)/100;
        if (kind!=='liquid') LM.holdJellyCells([c]);
        const original = snapshot(c);
        const next = Object.assign({},old,{sx:kx<0?-1:1,sy:ky<0?-1:1,kx:Math.abs(kx),ky:Math.abs(ky),mx:50,my:-30});
        lmTestReprojectUnit({number:2,connectionGeneration:1,_lmXf:()=>next,_lmForEachUnitCell:fn=>fn(c)},old);
        const immediate = snapshot(c), held = c._lmJellyHeld, cx = c._lmJellyCX;
        const expected = kind==='stale' ? original : original.map(p=>[kx*p[0]+50,ky*p[1]-30,p[2],p[3]]);
        const exact = expected.every(p=>immediate.some(q=>same(p,q)));
        let stable = true;
        if (kind!=='liquid' && kind!=='stale') {
            const out = LM.prepareJellyCells([c],[],false,0);
            stable = out.length===1 && immediate.every((p,i)=>same(p,snapshot(c)[i]));
        }
        const settled = c.points.every((p,i)=>p.rl===100 && c.pointsVel[i]===0) && !held && Number.isNaN(cx);
        const pass = kind==='liquid' ? exact && c.pointsVel.length===0 : kind==='stale' ? exact :
            name==='x odd' || name==='scale' ? settled && stable : exact && stable;
        results.push({name,pass,detail:JSON.stringify({exact,stable,settled,held})});
    }
    /* Global Rotate Map uses the same angular-state owner, including repeated flips. */
    LM._lmSpecCellStop(); LM.vnr=0;
    drawRender.scale=.061;
    const c=make(6,'jelly'); LM.cells=[c]; LM.indexedCells={10:c};
    const original=snapshot(c);
    for (const rotation of [1,2,3,0,1,0]) {
        LM.holdJellyCells([c]); window.application._applyAbsoluteVnr(rotation);
        const immediate=snapshot(c), out=LM.prepareJellyCells([c],[],false,0);
        const pass=out.length===1 && immediate.every((p,i)=>same(p,snapshot(c)[i]));
        results.push({name:'global held-to-step rotation '+rotation,pass,detail:JSON.stringify({rotation,pass})});
    }
    results.push({name:'round trip restores angular radii and velocities',pass:original.every((p,i)=>same(p,snapshot(c)[i])),detail:'0→1→2→3→0→1→0'});
    return results;
})()`, rCtx) as Array<{ name: string; pass: boolean; detail: string }>;
        for (const row of rows) check('RA-06-02 Jelly ' + row.name, row.pass, row.detail);
    }
}

groups.at('input');
/* #146 B61, B62: the real gamepad.js, hotkeysCommand.js and input-handlers.js in one page.
 * B61: B (macro feed) held on P1, the menu opened and closed with the focus moved to P2 meanwhile and
 * B never let go: no new feed on P2 until B is pressed again. B62: Dance held by a key and a pad
 * button: letting one go keeps Dance on while the other still holds it; the last one ends it. */
if (groups.on()) {
    type PadBtn = { pressed: boolean; value: number };
    const mkPad = (index = 0): { index: number; id: string; buttons: PadBtn[]; axes: number[] } =>
        ({ index, id: 'pad-' + index, buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] });
    const build = (padMap: Record<number, string> | null) => {
        const on: Record<string, Array<(e: unknown) => void>> = {}, log: string[] = [];
        let raf: (() => void) | null = null;
        const pad = mkPad();
        const pads: (ReturnType<typeof mkPad> | null)[] = [pad];
        const press = (index: number, i: number, down: boolean) => {
            const p = pads[index];
            if (!p) throw new Error('test pad is missing');
            p.buttons[i] = { pressed: down, value: down ? 1 : 0 };
        };
        const ov = { style: { display: 'none' }, offsetParent: null as unknown, offsetHeight: 0 };
        const store: Record<string, string> = {};
        if (padMap) store['lmGamepad'] = JSON.stringify({ v: 1, map: padMap });
        const names: Record<number, string> = { 69: 'E', 68: 'D', 78: 'N', 76: 'L', 90: 'Z', 67: 'C', 66: 'B' };
        const st = { focus: 'P1', dance: false, straight: false, scan: false, zoom: false, hist: false, bots: false, ring: false };
        const c: Record<string, unknown> = {
            console, Object, Number, String, Math, isFinite, parseFloat, JSON, Date,
            performance: { now: () => 1000 }, setTimeout: () => 0, clearTimeout() { },
            requestAnimationFrame: (f: () => void) => { raf = f; return 1; },
            addEventListener: (t: string, f: (e: unknown) => void) => { (on['win:' + t] = on['win:' + t] || []).push(f); },
            document: {
                hidden: false, activeElement: null, hasFocus: () => true,
                addEventListener: (t: string, f: (e: unknown) => void) => { (on['doc:' + t] = on['doc:' + t] || []).push(f); },
                getElementById: (id: string) => (id === 'overlays' ? ov : null)
            },
            navigator: { getGamepads: () => pads },
            localStorage: { getItem: (k: string) => (k in store ? store[k] : null), setItem: (k: string, v: string) => { store[k] = v; } },
            location: { pathname: '/' }, screen: { height: 1000 }, innerWidth: 1000, innerHeight: 800,
            /* the real window.lmUtil over this store, as its localStorage above */
            lmUtil: testHelpers.realLmUtil({ getItem: (k: string) => (k in store ? store[k]! : null), setItem: (k: string, v: string) => { store[k] = v; } }),
            lmT: (k: string) => k, textLanguage: {},
            /* the real settings model (the gamepad tuning values' ranges and defaults, #253 Workstream D) */
            lmSetting: testHelpers.realSettingModel().lmSetting,
            application: {
                macroFeed(onF: boolean) { log.push((onF ? 'feed:down:' : 'feed:up:') + st.focus); },
                dance(onD: boolean) { st.dance = !!onD; },
                limitPosition(onL: boolean) { st.straight = !!onL; },
                resetZoom(onZ: boolean) { st.zoom = !!onZ; },
                displayChatHistory(onH: boolean) { st.hist = !!onH; },
                macrobotFeed(onB: boolean) { st.bots = !!onB; },
                protocolMode: true, hideMenu() { },
                showMenu() { ov.style.display = 'block'; ov.offsetParent = {}; ov.offsetHeight = 1; }
            },
            /* the radial menu (smalltools.js): a release runs the command pointed at, a close does not */
            LMSmallTools: {
                radialDown() { st.ring = true; log.push('radial:open'); },
                radialUp() { if (st.ring) { st.ring = false; log.push('radial:run'); } },
                radialClose() { if (st.ring) { st.ring = false; log.push('radial:close'); } }
            },
            hotkeysSetup: {
                inputClassName: 'custom-key-in',
                getPressedKey: (e: { keyCode?: number }) => names[e.keyCode || 0] || '',
                mouseKey: () => ''
            },
            legendmod: { play: true, ws: 'wss://imsolo.pro/', setScanTrickHeld(onS: boolean) { st.scan = !!onS; } }, drawRender: { resizeCanvas() { } },
            $: () => ({ is: () => false, hide() { }, length: 0 }), defaultmapsettings: {}, defaultSettings: {}, ogario: {}
        };
        c['window'] = c;
        vm.createContext(c);
        const rdE = (rel: string) => fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', rel), 'utf8');
        vm.runInContext(rdE('hotkeysCommand.js'), c, { filename: 'hotkeysCommand.js' });
        c['hotkeys'] = { E: 'hk-macroFeed', D: 'hk-dance', N: 'hk-scanTrick', L: 'hk-limitposition', Z: 'hk-resetZoom', C: 'hk-clearChat', B: 'hk-bots-macrofeed' };
        vm.runInContext(rdE('core/input/input-handlers.js'), c, { filename: 'input-handlers.js' });
        (c['_lmInitInputHandlers'] as () => void)();
        vm.runInContext(rdE('gamepad.js'), c, { filename: 'gamepad.js' });
        (on['win:gamepadconnected'] || []).forEach((f) => f({ gamepad: pad }));
        const tgt = { tagName: 'CANVAS', className: '' };
        const doc = c['document'] as { onkeydown(e: unknown): void; onkeyup(e: unknown): void };
        return {
            log, st, pad, ov, ctx: c, pads, on, raf: () => raf,
            press,
            connect: (index: number, event = true) => {
                const p = pads[index] = mkPad(index);
                if (event) (on['win:gamepadconnected'] || []).forEach((f) => f({ gamepad: p }));
            },
            disconnect: (index: number, event = true) => {
                const p = pads[index];
                pads[index] = null;
                if (event && p) (on['win:gamepaddisconnected'] || []).forEach((f) => f({ gamepad: p }));
            },
            blur: () => (on['win:blur'] || []).forEach((f) => f({})),
            frame: () => { const f = raf; raf = null; if (f) f(); },
            menu: (open: boolean) => { ov.style.display = open ? 'block' : 'none'; ov.offsetParent = open ? {} : null; ov.offsetHeight = open ? 1 : 0; },
            btn: (i: number, down: boolean) => { pad.buttons[i] = { pressed: down, value: down ? 1 : 0 }; },
            key: (code: number, down: boolean) => (down ? doc.onkeydown : doc.onkeyup)({ keyCode: code, target: tgt, preventDefault() { } })
        };
    };
    /* B61: default map, B = hk-macroFeed */
    const g = build(null);
    g.btn(1, true); g.frame();                               /* B pressed on P1 */
    g.menu(true); g.frame();                                 /* menu opened: the hold is cut */
    g.st.focus = 'P2'; g.menu(false); g.frame(); g.frame();  /* focus moved, menu closed, B still down */
    const noRearm = g.log.join();
    g.btn(1, false); g.frame(); g.btn(1, true); g.frame();   /* let go, pressed again */
    const fresh = g.log.join();
    check('#146 B61: a pad hold cut by the menu does not start again on the player the focus moved to; a new press does',
        noRearm === 'feed:down:P1,feed:up:P1' && fresh === 'feed:down:P1,feed:up:P1,feed:down:P2', noRearm + ' | ' + fresh);
    /* #276 A6-IN-03: the HUD editor open (LMHudEditor.isEditing) blocks the pad as the menu does; a button held across it
     * starts nothing when it closes, a new press does. A6-IN-13: a button pressed while the Gamepad window suspended the pad
     * and no sample ran before it closed starts nothing either (the first sample after it only reads the buttons). */
    {
        const t = build({ 2: 'hk-dance' });
        let editing = false;
        t.ctx['LMHudEditor'] = { isEditing: () => editing };
        t.frame();
        editing = true; t.btn(2, true); t.frame();
        const inEditor = t.st.dance;
        editing = false; t.frame();
        const across = t.st.dance;
        t.btn(2, false); t.frame(); t.btn(2, true); t.frame();
        const freshE = t.st.dance;
        const u = build({ 2: 'hk-dance' });
        const gp = u.ctx['LMGamepad'] as { setSuspended(on: boolean): void };
        u.frame();
        gp.setSuspended(true); u.btn(2, true); gp.setSuspended(false); u.frame();
        const unsampled = u.st.dance;
        u.btn(2, false); u.frame(); u.btn(2, true); u.frame();
        check('#276 A6-IN-03 / -13: no pad hold in the HUD editor or from a press made while the Gamepad window had the pad; a new press holds',
            !inEditor && !across && freshE && !unsampled && u.st.dance, JSON.stringify({ inEditor, across, freshE, unsampled, after: u.st.dance }));
    }
    /* #229 gamepad audit: a command that throws (here the menu Start opens) ended the pad loop for the page
     * (no next animation frame, a later gamepadconnected found it still running) and left Feed held */
    {
        const t = build(null);
        t.btn(1, true); t.frame();                               /* B (Feed) held */
        (t.ctx['application'] as { showMenu(): void }).showMenu = () => { throw new Error('menu failed'); };
        t.btn(9, true);
        let threw = false;
        try { t.frame(); } catch (e) { threw = true; }           /* Start: the menu throws */
        const afterThrow = t.log.join();
        t.btn(9, false); t.btn(1, false); t.frame();
        t.btn(1, true); t.frame();                               /* the pad still works */
        check('#229: a pad command that throws releases the held Feed and the pad loop goes on (the next press feeds again)',
            !threw && afterThrow === 'feed:down:P1,feed:up:P1' && t.log.join() === 'feed:down:P1,feed:up:P1,feed:down:P1',
            JSON.stringify({ threw, afterThrow, log: t.log.join() }));
    }
    /* #229 G2: getGamepads() lists no pad for one frame while the pad stays connected (no gamepadconnected
     * follows): the loop ended for good; the page getting the focus back or shown again starts it once more */
    for (const how of ['focus', 'visibilitychange'] as const) {
        const t = build(null);
        t.pads[0] = null; t.frame();                             /* one empty frame: the loop ends */
        const ended = t.raf() === null;
        t.pads[0] = t.pad;
        (t.on[how === 'focus' ? 'win:focus' : 'doc:visibilitychange'] || []).forEach((f) => f({}));
        const restarted = t.raf() !== null;
        (t.on[how === 'focus' ? 'win:focus' : 'doc:visibilitychange'] || []).forEach((f) => f({}));
        t.btn(1, true); t.frame();                               /* the pad works again */
        check('#229 G2: after a frame with no pad listed, the window ' + how + ' restarts the pad loop once (a second one adds no loop) and the pad works',
            ended && restarted && t.log.join() === 'feed:down:P1', JSON.stringify({ ended, restarted, log: t.log.join() }));
    }
    /* B62: pad X on Dance, D on Dance */
    const rows: string[] = [];
    for (const order of ['key-first', 'pad-first']) {
        const h = build({ 2: 'hk-dance' });
        h.key(68, true); h.btn(2, true); h.frame();
        const both = h.st.dance;
        if (order === 'key-first') { h.key(68, false); } else { h.btn(2, false); h.frame(); }
        const oneLeft = h.st.dance;
        if (order === 'key-first') { h.btn(2, false); h.frame(); } else { h.key(68, false); }
        rows.push(order + ':' + both + ',' + oneLeft + ',' + h.st.dance);
    }
    check('#146 B62: Dance held by a key and a pad button stays on until the last of them is let go (both orders)',
        rows.join(' ') === 'key-first:true,true,false pad-first:true,true,false', rows.join(' '));
    /* the other hold commands, as Dance: Scan Trick, Limit position, Reset zoom, Clear chat (history while
     * held) and the bots' macro feed ended at the first of a key and a pad button let go */
    const holds: Array<[string, number, (b: ReturnType<typeof build>) => boolean]> = [
        ['hk-scanTrick', 78, (b) => b.st.scan],
        ['hk-limitposition', 76, (b) => b.st.straight],
        ['hk-resetZoom', 90, (b) => b.st.zoom],
        ['hk-clearChat', 67, (b) => b.st.hist],
        ['hk-bots-macrofeed', 66, (b) => b.st.bots]
    ];
    const hrows: string[] = [];
    for (const [cmd, code, isOn] of holds) {
        for (const order of ['key-first', 'pad-first']) {
            const h = build({ 2: cmd });
            h.key(code, true); h.btn(2, true); h.frame();
            const both = isOn(h);
            if (order === 'key-first') { h.key(code, false); } else { h.btn(2, false); h.frame(); }
            const oneLeft = isOn(h);
            if (order === 'key-first') { h.btn(2, false); h.frame(); } else { h.key(code, false); }
            const row = cmd + ':' + order + ':' + both + ',' + oneLeft + ',' + isOn(h);
            if (row !== cmd + ':' + order + ':true,true,false') hrows.push(row);
        }
    }
    check('hold commands (Scan Trick, Limit position, Reset zoom, Clear chat, bots macro feed) held by a key and a pad button stay on until the last of them is let go (both orders)',
        hrows.length === 0, hrows.join(' '));
    /* the radial menu held by a pad button (LB) and pointed at a command: a cut of the hold with the button
     * still down (the menu shown, Start pressed, the Gamepad window opened) closes it without running the
     * command, as Esc and the window's blur do; letting LB go runs it */
    const radial = (cut: (b: ReturnType<typeof build>) => void) => {
        const b = build({ 4: 'hk-radialMenu' });
        b.btn(4, true); b.frame();
        cut(b); b.frame();
        b.btn(4, false); b.frame();
        return b.log.join();
    };
    const rr = [
        'menu:' + radial((b) => b.menu(true)),
        'start:' + radial((b) => b.btn(9, true)),
        'window:' + radial((b) => (b.ctx['LMGamepad'] as { setSuspended(on: boolean): void }).setSuspended(true)),
        'release:' + radial(() => { })
    ].join(' ');
    check('gamepad: a radial menu held by a pad button closes without running its command when the menu, Start or the Gamepad window cuts the hold; letting the button go runs it',
        rr === 'menu:radial:open,radial:close start:radial:open,radial:close window:radial:open,radial:close release:radial:open,radial:run', rr);
    /* a key held across a change of the player you control (lmMbPlayers.focusSeq; _lmFocusInputEnd ended its
     * hold) does not hold the command for the player switched to: D (Dance) down on P1, Tab, pad X (Dance)
     * pressed and let go for P2 ended Dance only when D was let go too; E (macro feed) or pad B down from
     * before the switch kept the feed a new press started for P2 going after that press was let go */
    {
        const h = build({ 2: 'hk-dance' });
        const reg = { focusSeq: 0 };
        h.ctx['lmMbPlayers'] = reg;
        const switchTo = () => { reg.focusSeq++; h.st.dance = false; }; /* Tab: _lmFocusInputEnd ends Dance */
        const fed = h.ctx['_lmMacroFeedHeld'] as () => boolean;
        h.key(68, true);                          /* D: Dance on P1 */
        switchTo();
        h.btn(2, true); h.frame();                /* pad X pressed for P2 */
        const on = h.st.dance;
        h.btn(2, false); h.frame();               /* X let go, D still down */
        const row = ['dance:' + on + ',' + h.st.dance];
        h.key(69, true); const eNow = fed(); switchTo(); row.push('key:' + eNow + ',' + fed()); h.key(69, false);
        h.btn(1, true); h.frame(); const bNow = fed(); switchTo(); row.push('pad:' + bNow + ',' + fed());
        check('#146 a key or pad button held across a change of the player you control does not keep Dance or the macro feed on for the player switched to',
            row.join(' ') === 'dance:true,false key:true,false pad:true,false', row.join(' '));
    }
    /* RA-08-01: cancellation must never be treated as the final deliberate release. */
    for (const event of [false, true]) {
        for (const first of [0, 1]) {
            const h = build({ 4: 'hk-radialMenu' }); h.connect(1);
            h.press(first, 4, true); h.frame(); h.disconnect(first, event); h.frame();
            check('RA-08-01 radial owner disconnect (event=' + event + ', pad=' + first + ')',
                h.log.join() === 'radial:open,radial:close', h.log.join());
        }
        const h = build({ 4: 'hk-radialMenu' }); h.connect(1);
        h.press(0, 4, true); h.press(1, 4, true); h.frame(); h.disconnect(0, event); h.frame();
        const survived = h.st.ring && h.log.join() === 'radial:open';
        h.press(1, 4, false); h.frame();
        check('RA-08-01 surviving radial holder can deliberately release (event=' + event + ')',
            survived && h.log.join() === 'radial:open,radial:run', h.log.join());
    }
    {
        const h = build({ 4: 'hk-radialMenu' }); h.connect(1); h.press(0, 4, true); h.frame();
        h.disconnect(0); h.connect(0); h.press(0, 4, true); h.frame(); h.press(0, 4, false); h.frame();
        check('RA-08-01 same-index reconnect cancels the old ring and admits a new press',
            h.log.join() === 'radial:open,radial:close,radial:open,radial:run', h.log.join());
    }
    /* RA-08-02: the physical press, not the command aggregate, owns its focus. */
    for (let target = 2; target <= 6; target++) {
        for (const oldFirst of [true, false]) {
            const h = build(null); const reg = { focusSeq: 1 }; h.ctx['lmMbPlayers'] = reg;
            const fed = h.ctx['_lmMacroFeedHeld'] as () => boolean;
            h.connect(1); h.press(0, 1, true); h.frame();
            reg.focusSeq = target; h.st.focus = 'P' + target; // authoritative focus end stops old feed
            h.press(1, 1, true); h.frame();
            const started = fed() && h.log.join() === 'feed:down:P1,feed:down:P' + target;
            h.press(oldFirst ? 0 : 1, 1, false); h.frame();
            const one = fed() === oldFirst;
            h.press(oldFirst ? 1 : 0, 1, false); h.frame();
            check('RA-08-02 fresh pad P' + target + ' old release first=' + oldFirst,
                started && one && !fed() && h.log.join() === 'feed:down:P1,feed:down:P' + target + ',feed:up:P' + target, h.log.join());
        }
    }
    {
        const h = build({ 2: 'hk-resetZoom' }); const reg = { focusSeq: 1 }; h.ctx['lmMbPlayers'] = reg;
        h.connect(1); h.press(0, 2, true); h.frame(); reg.focusSeq++;
        h.press(1, 2, true); h.frame(); h.press(0, 2, false); h.frame();
        const survived = h.st.zoom;
        h.press(1, 2, false); h.frame();
        check('RA-08-02 view-level zoom survives focus change and first release', survived && !h.st.zoom);
    }
    /* RA-08-03: a later Start may block an earlier pad/button in the same frame. */
    for (const menuPad of [0, 1]) {
        const h = build(null); h.connect(1);
        h.press(0, 1, true); h.press(menuPad, 9, true); h.frame();
        h.menu(false); h.press(menuPad, 9, false); h.frame();
        const notRearmed = h.log.length === 0;
        h.press(0, 1, false); h.frame(); h.press(0, 1, true); h.frame();
        check('RA-08-03 same-frame Start cut, menu closed between frames (pad=' + menuPad + ')',
            notRearmed && h.log.join() === 'feed:down:P1', h.log.join());
    }
    for (const mode of ['suspend', 'remap', 'restore', 'free', 'reset']) {
        const h = build({ 4: 'hk-radialMenu' });
        const g = h.ctx['LMGamepad'] as { setSuspended(on: boolean): void; setButton(i: number, cmd: string): boolean; restore(s: Record<number, string>): void; free(cmd: string): void; resetMap(temp: boolean): void };
        h.btn(4, true); h.frame();
        if (mode === 'suspend') { g.setSuspended(true); g.setSuspended(false); }
        else if (mode === 'remap') { g.setButton(4, 'hk-macroFeed'); g.setButton(4, 'hk-radialMenu'); }
        else if (mode === 'restore') { g.restore({ 4: 'hk-macroFeed' }); g.restore({ 4: 'hk-radialMenu' }); }
        else if (mode === 'free') { g.free('hk-radialMenu'); g.setButton(4, 'hk-radialMenu'); }
        else { g.resetMap(true); g.setButton(4, 'hk-radialMenu'); }
        h.frame(); h.btn(4, false); h.frame();
        const cut = h.log.join() === 'radial:open,radial:close';
        h.btn(4, true); h.frame(); h.btn(4, false); h.frame();
        check('RA-08-03 inter-frame ' + mode + ' revokes hold without radial execution',
            cut && h.log.join() === 'radial:open,radial:close,radial:open,radial:run', h.log.join());
    }
    {
        /* #266 FX-INPUT-04 (decided: no press on return; replaces the #74 rearm): a button held while the page was left
         * does not press again when the focus returns before a new sample; its release and a new press do */
        const h = build(null); h.btn(1, true); h.frame(); h.blur(); h.frame();
        const held = h.log.join();
        h.btn(1, false); h.frame(); h.btn(1, true); h.frame();
        check('#266 FX-INPUT-04 gamepad: a button held across a focus loss does not press on return; released and pressed again it does',
            held === 'feed:down:P1,feed:up:P1' && h.log.join() === 'feed:down:P1,feed:up:P1,feed:down:P1', held + ' / ' + h.log.join());
    }

    /* RA-08-02: different buttons of one pad can share an imported hold binding. A focus
     * generation, not a player slot number, owns each press (switch away and back to P1). */
    {
        const h = build({ 1: 'hk-macroFeed', 2: 'hk-macroFeed' });
        const reg = { focusSeq: 1 }; h.ctx['lmMbPlayers'] = reg;
        const fed = h.ctx['_lmMacroFeedHeld'] as () => boolean;
        h.btn(1, true); h.frame();
        reg.focusSeq++; h.st.focus = 'P2'; h.btn(2, true); h.frame();
        const newOwner = fed() && h.log.join() === 'feed:down:P1,feed:down:P2';
        reg.focusSeq++; h.st.focus = 'P1'; h.frame();
        const noOld = !fed() && h.log.join() === 'feed:down:P1,feed:down:P2';
        h.btn(2, false); h.frame(); h.btn(2, true); h.frame();
        h.btn(1, false); h.frame(); const survived = fed();
        h.btn(2, false); h.frame();
        check('RA-08-02 duplicate binding on one pad, switch away/back requires a fresh press',
            newOwner && noOld && survived && !fed() &&
            h.log.join() === 'feed:down:P1,feed:down:P2,feed:down:P1,feed:up:P1', h.log.join());
    }
    /* Exercise the real mouse handlers and command-level ownership guard with both release orders. */
    for (const mouseFirst of [true, false]) {
        const h = build({ 2: 'hk-dance' });
        (h.ctx['hotkeysSetup'] as { mouseKey(which: number): string }).mouseKey = (which) => which === 2 ? 'MOUSE MIDDLE' : '';
        (h.ctx['hotkeys'] as Record<string, string>)['MOUSE MIDDLE'] = 'hk-dance';
        const mouse = (down: boolean) => (h.ctx[down ? 'onmousedown' : 'onmouseup'] as (event: unknown) => void)({
            which: 2, button: 1, target: { tagName: 'CANVAS' }, preventDefault() { }
        });
        mouse(true); h.btn(2, true); h.frame();
        const both = h.st.dance;
        if (mouseFirst) mouse(false); else { h.btn(2, false); h.frame(); }
        const one = h.st.dance;
        if (mouseFirst) { h.btn(2, false); h.frame(); } else mouse(false);
        check('RA-08-02 Dance mouse/pad release order mouse-first=' + mouseFirst, both && one && !h.st.dance);
    }
    {
        const h = build(null); let phone = true;
        h.ctx['_lmMobileFeedHeld'] = () => phone;
        const fed = h.ctx['_lmMacroFeedHeld'] as () => boolean;
        h.btn(1, true); h.frame(); h.btn(1, false); h.frame();
        const phoneSurvived = fed();
        phone = false;
        check('shared feed-held predicate retains the phone owner after pad release', phoneSurvived && !fed());
    }
    for (const event of [false, true]) {
        const h = build({ 4: 'hk-radialMenu' }); h.btn(4, true); h.frame();
        h.disconnect(0, event); h.frame();
        check('RA-08-01 final controller unplug (event=' + event + ')',
            h.log.join() === 'radial:open,radial:close', h.log.join());
    }

    /* Owner decision: ordinary held feed belongs to the physical press's life. Use the actual
     * input handlers, application feed loop and life-end owner, with a stub bound transport. */
    const lifeFeed = (old: 'key' | 'mouse' | 'pad', fresh: 'key' | 'mouse' | 'pad', endOldFirst: boolean) => {
        const h = build(null), app = h.ctx['application'] as Record<string, unknown>;
        const t = { target: {}, life: 1 };
        let sends = 0;
        h.ctx['lmActiveUnit'] = () => ({ ...t });
        h.ctx['core'] = { eject: () => { sends++; return true; } };
        h.ctx['lmClockMs'] = () => 0;
        h.ctx['_lmMergeDescriptors'] = (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d));
        const rd = (p: string) => fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'app', p), 'utf8');
        vm.runInContext(rd('app-input-actions.js'), h.ctx);
        vm.runInContext(rd('app-life-events.js'), h.ctx);
        /* The complete application descriptor replaces the fixture's dance stub. */
        const lm = h.ctx['legendmod'] as { dance?: boolean };
        (h.ctx['hotkeysSetup'] as { mouseKey(which: number): string }).mouseKey = (which) => which === 2 ? 'MOUSE MIDDLE' : '';
        (h.ctx['hotkeys'] as Record<string, string>)['MOUSE MIDDLE'] = 'hk-macroFeed';
        const physical = (kind: 'key' | 'mouse' | 'pad', down: boolean) => {
            if (kind === 'key') h.key(69, down);
            else if (kind === 'pad') { h.btn(1, down); h.frame(); }
            else (h.ctx[down ? 'onmousedown' : 'onmouseup'] as (event: unknown) => void)({
                which: 2, button: 1, target: { tagName: 'CANVAS' }, preventDefault() {}
            });
        };
        const end = app['_lmLifeInputEnd'] as (lost?: boolean) => void;
        const fed = h.ctx['_lmMacroFeedHeld'] as () => boolean;
        physical(old, true); const initial = sends === 1 && app['macroFeedActive'] && fed();
        h.key(68, true);
        end.call(app, false); t.life++;
        const oldExpired = !fed() && !app['macroFeedActive'] && lm.dance === true;
        physical(fresh, true);
        const newStarted = sends === 2 && app['macroFeedActive'] && fed();
        physical(endOldFirst ? old : fresh, false);
        const correct = !!app['macroFeedActive'] === endOldFirst && fed() === endOldFirst;
        physical(endOldFirst ? fresh : old, false);
        check('life-scoped feed: ' + old + '→' + fresh + ', old released first=' + endOldFirst,
            initial && oldExpired && newStarted && correct && !app['macroFeedActive'] && !fed() && lm.dance === true,
            [initial, oldExpired, newStarted, correct, app['macroFeedActive'], fed(), lm.dance, sends].join());
    };
    for (const old of ['key', 'mouse', 'pad'] as const) {
        for (const fresh of ['key', 'mouse', 'pad'] as const) {
            if (old !== fresh) for (const oldFirst of [true, false]) lifeFeed(old, fresh, oldFirst);
        }
    }
    {
        const h = build(null), app = h.ctx['application'] as Record<string, unknown>;
        let phone = true;
        h.ctx['_lmMobileFeedHeld'] = () => phone;
        h.ctx['lmActiveUnit'] = () => ({ target: {} });
        h.ctx['core'] = { eject: () => true };
        h.ctx['lmClockMs'] = () => 0;
        h.ctx['_lmMergeDescriptors'] = (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d));
        const rd = (p: string) => fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'app', p), 'utf8');
        vm.runInContext(rd('app-input-actions.js'), h.ctx); vm.runInContext(rd('app-life-events.js'), h.ctx);
        const call = (name: string, arg: boolean) => (app[name] as (v: boolean) => void)(arg);
        call('macroFeed', true); call('_lmLifeInputEnd', false);
        const survives = app['macroFeedActive'] === true;
        phone = false; call('macroFeed', false);
        check('life-scoped physical feed leaves intentional phone continuation unchanged', survives && !app['macroFeedActive']);
    }

    /* Reproduce the original owner decision after the old bound callback has already stopped:
     * a new feed starts successfully, then its release must not count an old physical press. */
    for (const transition of ['death', 'reconnect', 'same-pad', 'mobile']) {
        const h = build({ 1: 'hk-macroFeed', 2: 'hk-macroFeed' });
        const app = h.ctx['application'] as Record<string, unknown>;
        let life = 1, socket = {}, now = 0, phone = transition === 'mobile';
        const callbacks: Array<() => void> = [], sends: number[] = [];
        const target = h.ctx['legendmod'];
        h.ctx['lmActiveUnit'] = () => ({ target, sock: socket, life, focus: 1 });
        h.ctx['core'] = { eject: (bound: { life: number; sock: object }) => {
            if (bound.life !== life || bound.sock !== socket) return false;
            sends.push(life); return true;
        } };
        h.ctx['lmClockMs'] = () => now;
        h.ctx['setTimeout'] = (f: () => void) => { callbacks.push(f); return callbacks.length; };
        h.ctx['clearTimeout'] = () => {};
        h.ctx['_lmMobileFeedHeld'] = () => phone;
        h.ctx['_lmMergeDescriptors'] = (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d));
        const rd = (p: string) => fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'app', p), 'utf8');
        vm.runInContext(rd('app-input-actions.js'), h.ctx); vm.runInContext(rd('app-life-events.js'), h.ctx);
        (h.ctx['hotkeysSetup'] as { mouseKey(which: number): string }).mouseKey = (which) => which === 2 ? 'MOUSE MIDDLE' : '';
        (h.ctx['hotkeys'] as Record<string, string>)['MOUSE MIDDLE'] = 'hk-macroFeed';
        const mouse = (down: boolean) => (h.ctx[down ? 'onmousedown' : 'onmouseup'] as (event: unknown) => void)({
            which: 2, button: 1, target: { tagName: 'CANVAS' }, preventDefault() {}
        });
        const call = (name: string, arg: boolean) => (app[name] as (v: boolean) => void)(arg);
        if (phone) call('macroFeed', true);
        else if (transition === 'same-pad') { h.btn(1, true); h.frame(); }
        else h.key(69, true);
        call('_lmLifeInputEnd', transition === 'reconnect');
        if (transition === 'reconnect') socket = {};
        else life++;
        now = 10; callbacks[0](); // old callback already queued, even if cancellation cleared it
        if (transition === 'mobile') {
            const continued = app['macroFeedActive'] && sends.join() === '1,2' && callbacks.length === 2;
            phone = false; call('macroFeed', false); now = 20; callbacks[1]();
            check('intentional mobile feed rebinds within the same focus and ends on release',
                continued && !app['macroFeedActive'] && sends.join() === '1,2', sends.join());
        } else {
            const quiet = !app['macroFeedActive'] && sends.join() === '1';
            if (transition === 'same-pad') { h.btn(2, true); h.frame(); }
            else mouse(true);
            const fresh = app['macroFeedActive'] && sends.length === 2;
            if (transition === 'same-pad') { h.btn(2, false); h.frame(); }
            else mouse(false);
            check('old-life press cannot sustain fresh feed after old loop ended: ' + transition,
                quiet && fresh && !app['macroFeedActive'] && !(h.ctx['_lmMacroFeedHeld'] as () => boolean)(), sends.join());
        }
    }

    /* RA-08-V01 / V04: cross-life pad blur suppression until release (!isDown) and LMGamepad.cancelHolds */
    {
        const h = build(null);
        h.btn(1, true); h.frame();
        (h.ctx['_lmFeedInputEpoch'] as number) = ((h.ctx['_lmFeedInputEpoch'] as number) || 0) + 1; /* simulate new life */
        h.blur();
        h.frame();
        const heldCheck = h.ctx['_lmMacroFeedHeld'] as () => boolean;
        const blurSuppressed = !heldCheck() && h.log.filter((x) => x === 'feed:down:P1').length === 1;
        h.btn(1, false); h.frame();
        h.btn(1, true); h.frame();
        const rearmedAfterRelease = heldCheck() && h.log.filter((x) => x === 'feed:down:P1').length === 2;
        (h.ctx['LMGamepad'] as { cancelHolds(): void }).cancelHolds();
        const canceled = !heldCheck();
        check('#146 RA-08-V01 / V04: cross-life pad hold stays suppressed after blur until release, then rearms on fresh press; cancelHolds revokes active holds',
            blurSuppressed && rearmedAfterRelease && canceled, JSON.stringify({ blurSuppressed, rearmedAfterRelease, canceled, log: h.log }));
    }

}


/* #146: permanent feed owns a token before its first send and through timer callbacks.
 * Eject hooks can synchronously end a life, toggle a run or start its replacement. */
if (groups.on()) {
    const appSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'app', 'app-input-actions.js'), 'utf8');
    const lifeSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'app', 'app-life-events.js'), 'utf8');
    const autoSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'autoplay.js'), 'utf8');
    const build = () => {
        const callbacks: Array<() => void> = [];
        const cancelled = new Set<number>();
        const app: Record<string, unknown> = { feedIntervalPerm: null };
        const target = {};
        const c: Record<string, unknown> = {
            application: app, legendmod: {}, lmActiveUnit: () => ({ target }), resetonkeydown() {},
            defaultmapsettings: { macroFeeding: 10 },
            _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)),
            performance: { now: () => 0 },
            setTimeout: (f: () => void) => { callbacks.push(f); return callbacks.length; },
            clearTimeout: (id: number) => { cancelled.add(id); }
        };
        c['window'] = c;
        vm.createContext(c); vm.runInContext(appSrc, c); vm.runInContext(lifeSrc, c);
        const busy = block(autoSrc, 'function _apMacroBusy(');
        if (!busy) throw new Error('missing _apMacroBusy');
        vm.runInContext(busy + '\nwindow.busy = _apMacroBusy;', c);
        const call = (name: string, arg?: boolean) => (app[name] as (v?: boolean) => void)(arg);
        return { app, callbacks, cancelled, call, busy: c['busy'] as () => boolean };
    };
    {
        const h = build(); let busyDuring = false;
        h.app['feed'] = () => { busyDuring = h.busy(); h.call('_lmLifeInputEnd', true); return true; };
        h.call('macroFeedPerm', true);
        check('permanent feed: life end during first send leaves no timer; autoplay protected during send',
            busyDuring && h.callbacks.length === 0 && !h.app['feedIntervalPerm'] && !h.busy());
    }
    {
        const h = build(); let sends = 0;
        h.app['feed'] = () => { sends++; if (sends === 1) h.call('macroFeedPerm', true); return true; };
        h.call('macroFeedPerm', true);
        check('permanent feed: toggle off during first send neither recurses nor schedules',
            sends === 1 && h.callbacks.length === 0 && !h.busy(), String(sends));
    }
    for (const throws of [false, true]) {
        const h = build(); h.app['feed'] = () => true;
        h.call('macroFeedPerm', true);
        h.app['_lmFeedTick'] = () => {
            h.call('macroFeedPerm', true); h.call('macroFeedPerm', true);
            if (throws) throw new Error('old callback');
            return true;
        };
        try { h.callbacks[0](); } catch (e) { if (!throws) throw e; }
        const next = h.app['feedIntervalPerm'];
        let staleThrew = false;
        try { h.callbacks[0](); } catch (e) { staleThrew = true; }
        check('permanent feed: stale timer cannot rearm/clear replacement, throw=' + throws,
            !staleThrew && h.callbacks.length === 2 && next === 2 && h.app['feedIntervalPerm'] === 2 && !h.cancelled.has(2) && h.busy(),
            String(h.callbacks.length) + '/' + String(h.app['feedIntervalPerm']));
    }
    {
        const h = build(); h.app['feed'] = () => true;
        h.call('macroFeedPerm', true);
        h.app['_lmFeedTick'] = () => { h.call('_lmLifeInputEnd', true); return true; };
        h.callbacks[0]();
        check('permanent feed: life end during recurring send leaves no rearmed timer',
            h.callbacks.length === 1 && !h.app['feedIntervalPerm'] && !h.busy());
    }
}

/* #146 LM-COMBO-OWN-EVIDENCE: the one ownership read of a main-connection copy (mb-ghosts.js lmMbOwnUnitCell,
 * real code, with the real account test _lmMbAccountConflict of mb-feed-match.js): a copy linked to a unit's live
 * own cell (_lmMbTwin) whose account turns out to be another one (agar.io) is not that unit's cell any more
 * (the eats then report it as an enemy: 'kill', the recap, the bookmark); the same or an unknown account keeps the link */
if (groups.on()) {
    const fns = ['function _lmMbOwnLive(', 'function lmMbOwnUnitCell(', 'function _lmMbAccountConflict('].map((s) => block(v4, s));
    if (fns.some((f) => !f)) check('#146 LM-COMBO-OWN-EVIDENCE: ownership code found', false);
    else {
        const unit = { player: true, number: 1, connectionGeneration: 5, _lmOwnsId: (id: number) => id === 80 };
        const ctx: Record<string, unknown> = { console, spects: [unit], legendmod: { integrity: true, serverType: 'agario', indexedCells: {} } };
        ctx['window'] = ctx;
        vm.createContext(ctx);
        vm.runInContext(fns.join('\n') + '\nfunction lmMbUnitValid() { return true; }\nfunction lmUnitCellId(raw, n) { return raw + n * 4294967296; }\n' +
            'window.own = lmMbOwnUnitCell;', ctx);
        const own = ctx['own'] as (c: Record<string, unknown>, raw?: number) => boolean;
        const twin = { id: 80, spectator: 1, isPlayerCellMulti: true, _lmOwner: unit, _lmGen: 5, accID: 111 };
        const main: Record<string, unknown> = { id: 50, spectator: 0, _lmMbTwin: twin, accID: 0 };
        const unknown = own(main, 50);
        main['accID'] = 111;
        const same = own(main, 50);
        main['accID'] = 222;
        const other = own(main, 50);
        (ctx['legendmod'] as Record<string, unknown>)['serverType'] = 'private';
        const otherPrivate = own(main, 50);
        check('#146 LM-COMBO-OWN-EVIDENCE: a copy linked to a unit\'s own cell is ours with an unknown or the same account, not once its account is another (agar.io)',
            unknown && same && !other && otherPrivate, [unknown, same, other, otherPrivate].join());
    }
}

/* #146 RA-03-01/02: addBox _busy reentrancy guard + rollback on attach failure, and _lmMbAskFirst capacity/busy gate */
if (groups.on()) {
    const facSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'spect', 'factories.js'), 'utf8');
    const mbSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'app', 'app-multibox.js'), 'utf8');
    const reg: Record<string, unknown> & { _busy: boolean; count(): number; reserved: Record<number, number>; reserve(): { slotId: number; slotEpoch: number }; attach(): boolean; release(id: number): void } = {
        _busy: false, reserved: {},
        count: () => 1,
        reserve() { reg.reserved[2] = 1; return { slotId: 2, slotEpoch: 1 }; },
        attach: () => false,
        release(id: number) { reg.reserved[id] = 0; }
    };
    let innerRet: unknown = 'unset', spectClosedThrows = false;
    const removedUnits: unknown[] = [];
    const fCtx: Record<string, unknown> = {
        console: { log() { }, warn() { }, error() { } },
        toastr: { warning() { } }, lmT: (k: string) => k, lmMbPlayers: reg, lmMbCapacity: () => 6,
        legendmod: { multiBoxPlayerExists: false },
        lmSpects: { add() { }, remove(s: unknown) { removedUnits.push(s); } },
        Spect: Object.assign(function (this: Record<string, unknown>) {
            this['closeConnection'] = () => { if (spectClosedThrows) throw new Error('close threw'); };
        }, { _lmNoUnitServer: () => '' }),
        application: {
            ensureMbSlots() { innerRet = (fCtx['addBox'] as () => unknown)(); },
            _lmMbPlain: { slot: 2 },
            _lmMbPick() { throw new Error('must not pick while busy or full'); }
        },
        _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s))
    };
    fCtx['window'] = fCtx;
    vm.createContext(fCtx);
    vm.runInContext(facSrc + '\n' + mbSrc, fCtx);
    spectClosedThrows = true;
    const outerRet = (fCtx['addBox'] as () => unknown)();
    const rollbackOk = outerRet === null && innerRet === null && reg.reserved[2] === 0 && reg._busy === false && removedUnits.length === 1;
    const appMb = fCtx['application'] as { _lmMbAskFirst(): boolean; _lmMbPlain: unknown };
    reg._busy = true;
    const busyRefused = appMb._lmMbAskFirst() === false && !!appMb._lmMbPlain;
    reg._busy = false;
    reg.count = () => 6;
    const fullRefused = appMb._lmMbAskFirst() === false && !!appMb._lmMbPlain;
    check('#146 RA-03-01/02: addBox blocks reentrant call & rolls back even when closeConnection throws; _lmMbAskFirst gates on busy/capacity',
        rollbackOk && busyRefused && fullRefused, JSON.stringify({ rollbackOk, busyRefused, fullRefused }));
}

/* #136 LAT-08: transform readiness settles deferred focus (_lmFocusWait / held first spawn) via real
 * _lmOwnCellVote / _lmOriSet / setMapOffset / _lmScheduleReadyFocus without waiting for another world packet,
 * cancels cleanly on every obsolete state, preserves mirrored centre/aim without recomputing metrics or reswapping */
if (groups.on()) {
    const R = (p: string): string => fs.readFileSync(path.join(_lmResolvePath('LMexpress'), '..', p), 'utf8').replace(/\r\n/g, '\n');

    interface Lat08Unit extends Omit<SwapUnit, '_lmSpawnHold' | 'transformReady'> {
        slotId: number;
        slotEpoch: number;
        connectionGeneration: number;
        mapOffsetFixed: boolean;
        integrity: boolean | null;
        _lmSameFrame: boolean;
        _lmOri: string;
        fixX: number;
        fixY: number;
        fix3x: number;
        fix3y: number;
        _lmKX: number;
        _lmKY: number;
        mapOffsetX: number;
        mapOffsetY: number;
        _lmOwnVoteW: number;
        _lmOriStreakC: number;
        _lmOriStreakN: number;
        _lmOriVerifiedC: number;
        _lmOriConflictAt: number;
        _lmSpawnSeenAt: number;
        _lmFocusClaimed?: boolean;
        _lmOwn: Array<Record<string, unknown>>;
        _lmWorldAt: number;
        calcCalls: number;
        cursorCalls: number;
        transformReady(): boolean;
        isSocketOpen(): boolean;
        _lmCentreOk(): boolean;
        _lmOriSet(s: string): void;
        _lmOriVote(c: number, why: string): void;
        _lmOwnCellVote(m: number): void;
        setMapOffset(l: number, t: number, r: number, b: number): void;
        _lmSpawnHold(now: number): boolean;
        getOwnPlayerCells(): Array<Record<string, unknown>>;
    }
    type Lat08Ctx = SwapCtx & {
        menuHidden: number;
        Spect: new (n: number) => Lat08Unit;
        lmMbPlayers: SwapCtx['lmMbPlayers'] & {
            selectPlayer(target: unknown, why?: string): boolean;
            setDeathMenuAt(at: number): void;
        };
    } & Record<string, unknown>;

    function lat08Fixture(opts?: { mainAlive?: boolean; ownCell?: boolean }) {
        opts = opts || {};
        let now = 50000;
        const queued: Array<() => void> = [];
        const ctx = {
            console: { log() { }, warn() { }, error() { } },
            toastr: {},
            Date: Object.assign(function () { return new Date(now); }, { now: () => now }),
            performance: { now: () => now },
            menuShown: 0,
            menuHidden: 0,
            queueMicrotask: (fn: () => void) => { queued.push(fn); },
            setTimeout: () => 0,
            clearTimeout: () => { },
            LM_WORLD_SIZE: 14142,
            LM_MB_SPAWN_HOLD_MS: 3000,
            LM_MB_DEATH_MENU_MS: 8000,
            LM_ORI: [[1, 1], [-1, 1], [1, -1], [-1, -1]],
            LM_GHOST_MAX_DT: 4000, LM_GHOST_TOL0: 350, LM_GHOST_SPEED: 0.5, LM_GHOST_MASS: 0.4, LM_GHOST_VOTE_GAP: 500,
            lmRawToWorld: (x: number, off: number, s: number, d: number, k: number) => s * k * (x + off) + d,
            lmWorldToRaw: (x: number, off: number, s: number, d: number, k: number) => (x - d) / (s * k) - off,
            lmMainCentre: () => 0,
            lmMainScale: () => 1,
            lmDisplayFlip: (v: number) => v,
            lmXfFwd: (raw: number, axis: number, t: { ok: boolean; same: boolean; cx: number; cy: number; sx: number; sy: number; dx: number; dy: number; kx: number; ky: number; mx: number; my: number; mkx: number; mky: number }) => {
                const cx = axis ? t.cy : t.cx, s = axis ? t.sy : t.sx, d = axis ? t.dy : t.dx, k = axis ? t.ky : t.kx, m = axis ? t.my : t.mx, mk = axis ? t.mky : t.mkx;
                return t.same ? (raw - m) * mk : s * k * (raw - cx) + d;
            },
            lmXfInv: (w: number, axis: number, t: { ok: boolean; same: boolean; cx: number; cy: number; sx: number; sy: number; dx: number; dy: number; kx: number; ky: number; mx: number; my: number; mkx: number; mky: number }) => {
                const cx = axis ? t.cy : t.cx, s = axis ? t.sy : t.sx, d = axis ? t.dy : t.dx, k = axis ? t.ky : t.kx, m = axis ? t.my : t.mx, mk = axis ? t.mky : t.mkx;
                return t.same ? w / mk + m : (w - d) / (s * k) + cx;
            },
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            lmFoodRefInvalidate() { },
            lmFoodSyncSource() { },
            lmSpectIdx: () => ({ push(a: unknown[], it: unknown) { a.push(it); }, of(a: unknown[], it: unknown) { return a.indexOf(it); }, remove(a: unknown[], it: unknown) { const i = a.indexOf(it); if (i >= 0) a.splice(i, 1); }, filter(a: unknown[]) { return a; } }),
            lmUnitProfileIdx: (u: { slotId?: number; number: number }) => u.slotId || u.number,
            getActiveSpect: (n: number) => (ctx.spects as unknown as Lat08Unit[]).find((s) => s.number === n) || null,
            drawRender: { _lmOnUnitSpawn() { } },
            document: { activeElement: null }
        } as unknown as Lat08Ctx;
        ctx.window = ctx;
        vm.createContext(ctx);
        testHelpers.loadCoordSpaces(ctx);
        vm.runInContext(sourcePaths.NET_TICK_PER_ENTRY + v4.slice(a, b), ctx);
        const uxfAst = sourceAst.symbols(R('LMexpress/engine/spect/unit-transform.js'));
        const uxfMethods = ['transformReady', '_lmOriSet', '_lmOriIndex', '_lmOriVote', '_lmOwnCellVote', '_lmXf', '_lmApplyTransform', '_lmReproject', '_lmForEachUnitCell', '_lmSetElBorder', 'setMapOffset']
            .map((fn) => uxfAst.symbol(fn))
            .filter((x): x is string => Boolean(x));
        const sendCentre = sourceAst.symbols(R('LMexpress/engine/spect/unit-send.js')).symbol('_lmCentreOk');
        const spawnHoldMethod = block(sp, '    _lmSpawnHold(now) {');
        const unitBody = [
            'window.Spect = class Spect {',
            '    constructor(n) {',
            '        this.number = n; this.player = true; this.active = true; this.respawns = 0;',
            '        this.slotId = n + 1; this.slotEpoch = 1; this.connectionGeneration = 1;',
            '        this.socket = { readyState: 1, OPEN: 1 }; this.openSecond = false;',
            '        this.integrity = true; this.mapOffsetFixed = true; this._lmSameFrame = false;',
            '        this._lmOri = "PROVISIONAL"; this._lmOriStreakC = -1; this._lmOriStreakN = 0; this._lmOriVerifiedC = -1; this._lmOriConflictAt = 0;',
            '        this.fixX = 1; this.fixY = 1; this.fix3x = 0; this.fix3y = 0; this._lmKX = 1; this._lmKY = 1; this.mapOffsetX = 0; this.mapOffsetY = 0;',
            '        this._lmLife = 1; this._lmCentreLife = 1; this.playerX = 500; this.playerY = -700;',
            '        this._lmOwnVoteW = 0; this._lmWorldAt = 100; this._lmSpawnSeenAt = 0; this._lmFocusWait = 0; this._lmWantFocusAt = 0;',
            '        this._lmReadyFocusToken = null; this._lmCalibSnaps = []; this._lmOwn = []; this.calcCalls = 0; this.cursorCalls = 0;',
            '    }',
            '    isSocketOpen() { return !!this.socket && this.socket.readyState === (this.socket.OPEN || 1); }',
            '    getOwnPlayerCells() { return this._lmOwn; }',
            '    calculatePlayerMassAndPosition(ownCells) { this.calcCalls++; if (ownCells && ownCells.length) { this._lmCentreLife = this._lmLife; } }',
            '    sendCursor() { this.cursorCalls++; }',
            '    respawn() { this.respawns++; }',
            '    _lmSpawn() { return true; }',
            '    _lmTryElInitialSpawn() { return true; }',
            '    detectOrientation() { }',
            spectMethods.join('\n'),
            spawnHoldMethod || '',
            '};',
            'window._lmMergeDescriptors(window.Spect.prototype, {\n' + uxfMethods.concat(sendCentre ? [sendCentre] : []).join(',\n') + '\n});',
            'var application = window.application = { _lmAutoRespMenuT: null, hideMenu() { window.menuHidden++; }, showMenu() { window.menuShown++; }, cacheCustomSkin() { }, mbSlots: [0, 1, 2], selectedOldProfile: 0,\n' + appMethods.join(',\n') + ' };',
            'var legendmod = window.legendmod = { play: true, multiBoxPlayerExists: true, cells: [], indexedCells: {}, foodMulti: [], playerCellsMulti: [], mapOffsetFixed: true, mapOffsetX: 0, mapOffsetY: 0, ws: "wss://x", serverType: "agario", integrity: true }, LM = legendmod;',
            'var profiles = [], ogarcopythelb = {}; function play() { legendmod.play = true; }'
        ].join('\n');
        vm.runInContext(unitBody, ctx);
        ctx.legendmod.play = opts.mainAlive !== false;
        ctx.spects.length = 0;
        for (const n of [1, 2]) {
            const u = new ctx.Spect(n);
            const r = ctx.lmMbPlayers.reserve();
            u.slotId = r.slotId as number;
            u.slotEpoch = r.slotEpoch as number;
            u.connectionOpened = true;
            u.active = true;
            ctx.lmMbPlayers.attach(u as unknown as SwapUnit);
            LCW.put(ctx.lmMbPlayers, u as unknown as SwapUnit);
            if (opts.ownCell !== false) {
                const c = { id: 2000 + n, spectator: n, removed: false, _lmGen: u.connectionGeneration, _lmRawX: 500, _lmRawY: -700, x: 500, y: -700, targetX: 500, targetY: -700, size: 60, targetSize: 60 };
                u._lmOwn.push(c);
                const lm = ctx.legendmod as unknown as { cells: Array<Record<string, unknown>>; indexedCells: Record<string, Record<string, unknown>> };
                lm.cells.push(c);
                lm.indexedCells[String(c.id)] = c;
            }
            ctx.spects.push(u as unknown as SwapUnit);
        }
        ctx.multiboxPlayerEnabled = null;
        const got: string[] = [];
        ctx.LMEvents.on('multiboxSwap', (d) => got.push(d.unit + '<' + d.previous));
        const u = ctx.spects[0] as unknown as Lat08Unit;
        const flushReady = () => { while (queued.length) queued.shift()!(); };
        return {
            ctx, got, u,
            u2: ctx.spects[1] as unknown as Lat08Unit,
            now: () => now,
            advance(ms: number) { now += ms; },
            choose(unit: Lat08Unit = u) { ctx.lmMbPlayers.selectPlayer(unit, 'switch'); },
            verifyByVotes(unit: Lat08Unit = u, mirrorMask = 3) {
                unit._lmWorldAt += 16;
                unit._lmOwnCellVote(mirrorMask);
                unit._lmWorldAt += 16;
                unit._lmOwnCellVote(mirrorMask);
            },
            flushReady
        };
    }

    // 1. Provisional living unit selected via Tab/roster switch settles via two real _lmOwnCellVote calls (no new world packet),
    // reprojects centre/cells accurately, and never recomputes metrics or reswaps on repeat.
    {
        const f = lat08Fixture({ mainAlive: true });
        f.u.openSecond = true;
        f.choose();
        check('#136 LAT-08: provisional living unit preserves P1 focus with _lmFocusWait=1',
            !f.ctx.multiboxPlayerEnabled && f.u._lmFocusWait === 1, 'focus=' + f.ctx.multiboxPlayerEnabled + ' wait=' + f.u._lmFocusWait);
        const calcBefore = f.u.calcCalls;
        const cursorBefore = f.u.cursorCalls;
        f.verifyByVotes(f.u, 3);
        check('#136 LAT-08: _lmOwnCellVote verified orientation and armed microtask before flush',
            f.u._lmOri === 'VERIFIED' && f.u.transformReady() && !f.ctx.multiboxPlayerEnabled,
            'ori=' + f.u._lmOri + ' focus=' + f.ctx.multiboxPlayerEnabled);
        f.flushReady();
        const reprojectedOk = f.u.playerX === -500 && f.u.playerY === 700 &&
            (f.u._lmOwn[0]['x'] as number) === -500 && (f.u._lmOwn[0]['y'] as number) === 700 &&
            f.u._lmCentreOk();
        check('#136 LAT-08: readiness microtask settles selected focus without new world packet & preserves reprojected centre/aim',
            f.ctx.multiboxPlayerEnabled === f.u.number && f.got.join() === '1<0' &&
            !f.u._lmFocusWait && !f.u._lmWantFocusAt && f.u.respawns === 0 &&
            f.u.calcCalls === calcBefore && f.u.cursorCalls === cursorBefore && reprojectedOk,
            JSON.stringify({ focus: f.ctx.multiboxPlayerEnabled, got: f.got, wait: f.u._lmFocusWait, calc: f.u.calcCalls, reprojectedOk, px: f.u.playerX, py: f.u.playerY }));
        f.u.beforecalculation();
        f.verifyByVotes(f.u, 0);
        f.flushReady();
        check('#136 LAT-08: repeated world packet / readiness does not reswap',
            f.got.length === 1 && f.u.respawns === 0, f.got.join());
    }

    // 2. Held first spawn (openSecond=false, _lmSpawnSeenAt>0): settles on orientation readiness, clears death menu latch,
    // and when hold expires (3000 ms) beforecalculation -> _lmFocusWait settles on later readiness too.
    {
        const f = lat08Fixture({ mainAlive: false });
        f.ctx.lmMbPlayers.setDeathMenuAt(f.now());
        f.u.beforecalculation(); /* sets _lmSpawnSeenAt via _lmSpawnHold and computes initial centre */
        check('#136 LAT-08: held first spawn keeps focus deferred while PROVISIONAL',
            !f.u.openSecond && f.u._lmSpawnSeenAt > 0 && !f.ctx.multiboxPlayerEnabled && f.got.length === 0,
            JSON.stringify({ openSecond: f.u.openSecond, seenAt: f.u._lmSpawnSeenAt, got: f.got }));
        f.verifyByVotes(f.u, 0);
        f.flushReady();
        check('#136 LAT-08: held first spawn settles on orientation readiness and hides death menu',
            f.u.openSecond && f.ctx.multiboxPlayerEnabled === f.u.number && f.got.join() === '1<0' &&
            f.ctx.menuHidden === 1 && f.ctx.window._lmMbDeathMenuAt === 0,
            JSON.stringify({ openSecond: f.u.openSecond, focus: f.ctx.multiboxPlayerEnabled, got: f.got, hidden: f.ctx.menuHidden }));

        const g = lat08Fixture({ mainAlive: true });
        g.u.beforecalculation();
        g.advance(3001);
        g.u.beforecalculation(); /* hold expired -> openSecond=true, _lmFocusWait=1 */
        check('#136 LAT-08: expired 3 s hold leaves openSecond=true and _lmFocusWait=1',
            g.u.openSecond && g.u._lmFocusWait === 1 && !g.ctx.multiboxPlayerEnabled,
            'wait=' + g.u._lmFocusWait);
        g.verifyByVotes(g.u, 0);
        g.flushReady();
        check('#136 LAT-08: expired hold settles via readiness microtask',
            g.ctx.multiboxPlayerEnabled === g.u.number && g.got.join() === '1<0' && !g.u._lmFocusWait,
            g.got.join());

        const h = lat08Fixture({ mainAlive: true });
        h.u._lmFocusClaimed = true;
        h.u.beforecalculation();
        h.verifyByVotes(h.u, 0);
        h.flushReady();
        check('#136 LAT-08: held first spawn with _lmFocusClaimed settles openSecond without stealing focus',
            h.u.openSecond && !h.ctx.multiboxPlayerEnabled && h.got.length === 0,
            JSON.stringify({ openSecond: h.u.openSecond, focus: h.ctx.multiboxPlayerEnabled, got: h.got }));
    }

    // 3. Expanding Land / same-frame setMapOffset border transition schedules readiness too.
    {
        const f = lat08Fixture({ mainAlive: true });
        f.u.integrity = false;
        f.u.mapOffsetFixed = false;
        f.u._lmOri = 'WAITING_BORDER';
        f.u.openSecond = true;
        f.choose();
        check('#136 LAT-08: waiting-border living unit defers focus with _lmFocusWait=1',
            f.u._lmFocusWait === 1 && !f.ctx.multiboxPlayerEnabled, 'wait=' + f.u._lmFocusWait);
        f.u.setMapOffset(-7071, -7071, 7071, 7071);
        f.flushReady();
        check('#136 LAT-08: setMapOffset transition settles deferred focus in microtask',
            f.ctx.multiboxPlayerEnabled === f.u.number && f.got.join() === '1<0' && !f.u._lmFocusWait,
            f.got.join());
    }

    // 3b. Expanding Land _lmSetElBorder transition schedules readiness too.
    {
        const f = lat08Fixture({ mainAlive: true });
        (f.ctx.legendmod as unknown as { isLegendWorld?: boolean }).isLegendWorld = true;
        f.u.integrity = false;
        f.u.mapOffsetFixed = false;
        f.u._lmOri = 'WAITING_BORDER';
        f.u.openSecond = true;
        f.choose();
        f.u.setMapOffset(-7071, -7071, 7071, 7071);
        f.flushReady();
        check('#136 LAT-08: Expanding Land _lmSetElBorder transition settles deferred focus in microtask',
            f.ctx.multiboxPlayerEnabled === f.u.number && f.got.join() === '1<0' && !f.u._lmFocusWait,
            f.got.join());
    }

    // 4. All obsolete continuation guards cancel cleanly without side effects, plus swap listener re-selection safety.
    for (const cancel of [
        'select-P1', 'select-other', 'life', 'generation', 'socket', 'epoch',
        'dead', 'terminate', 'no-own', 'unplaced-again', 'invalid-centre'
    ] as const) {
        const f = lat08Fixture({ mainAlive: true });
        f.u.openSecond = true;
        f.choose();
        f.verifyByVotes(f.u, 0);
        switch (cancel) {
            case 'select-P1': f.ctx.lmMbPlayers.selectPlayer(null, 'switch'); break;
            case 'select-other':
                f.u2._lmOri = 'VERIFIED';
                f.ctx.lmMbPlayers.selectPlayer(f.u2, 'switch');
                break;
            case 'life': f.u._lmLife = (f.u._lmLife || 0) + 1; break;
            case 'generation': f.u.connectionGeneration++; break;
            case 'socket': f.u.socket = { readyState: 1, OPEN: 1 }; break;
            case 'epoch': f.u.slotEpoch++; break;
            case 'dead':
                f.u.active = false;
                LCW.put(f.ctx.lmMbPlayers, f.u as unknown as SwapUnit);
                break;
            case 'terminate':
                f.u.terminate('death');
                LCW.put(f.ctx.lmMbPlayers, f.u as unknown as SwapUnit);
                break;
            case 'no-own': f.u._lmOwn.length = 0; break;
            case 'unplaced-again': f.u.mapOffsetFixed = false; break;
            case 'invalid-centre': f.u._lmCentreLife = 0; break;
        }
        const before = f.got.length;
        const ctl = f.ctx.multiboxPlayerEnabled;
        f.flushReady();
        check('#136 LAT-08: obsolete continuation cancels cleanly (' + cancel + ')',
            f.got.length === before && f.ctx.multiboxPlayerEnabled === ctl && f.u.respawns === 0,
            'got=' + f.got.length + ' vs ' + before + ' ctl=' + f.ctx.multiboxPlayerEnabled);
    }

    // Swap listener choosing another unit synchronously during readiness settlement keeps the listener's choice.
    {
        const f = lat08Fixture({ mainAlive: false });
        f.ctx.lmMbPlayers.setDeathMenuAt(f.now());
        f.u2._lmOri = 'VERIFIED';
        f.u.openSecond = true;
        f.choose();
        f.verifyByVotes(f.u, 0);
        f.ctx.LMEvents.on('multiboxSwap', (d) => {
            if (d.unit === 1) f.ctx.lmMbPlayers.selectPlayer(f.u2, 'api');
        });
        f.flushReady();
        check('#136 LAT-08: synchronous swap listener choosing P3 preserves listener choice and death menu latch',
            f.ctx.multiboxPlayerEnabled === 2 && f.got.join() === '1<0,2<1' && f.ctx.menuHidden === 0,
            JSON.stringify({ focus: f.ctx.multiboxPlayerEnabled, got: f.got, hidden: f.ctx.menuHidden }));
    }
}

groups.at('lifecycle');
/* #186 NO FOCUS: window blur displays NO FOCUS without triggering Pause; the cell keeps moving: the mouse
 * still steers P1 and the Multibox units, the 40 ms aim keeps going out at its normal rate and nothing
 * is held on its centre (a player's report 2026-12-11: the cell stopped when the window lost the focus). */
if (groups.on()) {
    /* 1. app-spectator-controls.js: ignores child element blur, toggles _lmWindowBlur on window blur/focus without pausing, refreshes cursor on focus */
    const scSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'app', 'app-spectator-controls.js'), 'utf8');
    const scOn: Record<string, Array<(e?: unknown) => void>> = {};
    const scState = { hudVisible: false, hudText: '', cursorRefreshed: 0, pauseCalled: 0 };
    const scApp: Record<string, unknown> = { pause: false, setPause() { scState.pauseCalled++; } };
    const scCtx: Record<string, unknown> = {
        console,
        application: scApp,
        ogario: { pause: false },
        legendmod: { play: true, multiBoxPlayerExists: false, getCursorPosition() { scState.cursorRefreshed++; } },
        $: (s: string) => s === '#pause-hud' ? { length: 1, text: (t: string) => { scState.hudText = t; }, show: () => { scState.hudVisible = true; }, hide: () => { scState.hudVisible = false; } } : { length: 0 },
        lmT: (k: string) => k,
        _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)),
        addEventListener: (t: string, fn: (e?: unknown) => void) => { (scOn[t] = scOn[t] || []).push(fn); }
    };
    scCtx['window'] = scCtx;
    vm.createContext(scCtx);
    vm.runInContext(scSrc, scCtx);
    const scWin = vm.runInContext('window', scCtx);
    (scOn['blur'] || []).forEach((f) => f({ target: { id: 'chat-input' } })); /* internal element blur must NOT show NO FOCUS */
    const ignoreInnerBlur = !scApp['_lmWindowBlur'] && !scState.hudVisible;
    (scOn['blur'] || []).forEach((f) => f({ target: scWin }));
    const winBlurOk = scApp['_lmWindowBlur'] === true && scState.hudVisible === true && scState.hudText === 'settings.noFocus' && scApp['pause'] === false && scState.pauseCalled === 0;
    (scOn['focus'] || []).forEach((f) => f({ target: scWin }));
    const winFocusOk = scApp['_lmWindowBlur'] === false && scState.hudVisible === false && scState.cursorRefreshed === 1;
    /* #266 FX-INPUT-11: the pause HUD has one owner. The anti-beat note (anti.js) over Auto Play's note: after its
     * 3 s the owner shows Auto Play's note again (anti.js put "Pause" back, over Auto Play) */
    {
        let html = '', timer: (() => void) | null = null;
        const hud = { length: 1, text: (t: string) => { html = t; }, html: (h: string) => { html = h; }, show() { }, hide() { } };
        const app: Record<string, unknown> = { pause: false };
        const ctx: Record<string, unknown> = {
            console, application: app, ogario: { pause: false }, legendmod: { play: true }, autoPlay: true,
            $: (s: string) => s === '#pause-hud' ? hud : { length: 0 }, lmT: (k: string) => k,
            setTimeout: (fn: () => void) => { timer = fn; return 1; }, clearTimeout() { },
            _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)), addEventListener() { }
        };
        ctx['window'] = ctx;
        vm.createContext(ctx);
        vm.runInContext(scSrc, ctx);
        const note = app['_lmPauseHudNote'] as ((k: string, t?: string) => void) | undefined;
        if (note) { note.call(app, 'auto', 'teammate'); note.call(app, 'beat', 'beat 1%'); }
        const during = html;
        if (timer) (timer as () => void)();
        check('#266 FX-INPUT-11: the anti-beat note over Auto Play\'s note, then Auto Play\'s note again (the pause HUD\'s one owner)',
            !!note && during === 'beat 1%' && html === 'teammate', JSON.stringify({ during, html }));
    }

    /* 2. world-init.js + render-scene-gate.js: mousemove still steers on both global & canvas handlers while blurred, the periodic tick keeps sending, mousedown ignores mobile emulated taps while keeping desktop focus click without LMB scanTrick */
    const wiSrc2 = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'world', 'world-init.js'), 'utf8');
    const rsgSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'render', 'render-scene-gate.js'), 'utf8');
    const wiOn: Record<string, Array<(e: Record<string, unknown>) => void>> = {};
    let wiTickFn: () => void = () => { };
    let wiCursorUpdates = 0, wiLmbCalls: boolean[] = [], wiSentPos = 0;
    const wiApp: Record<string, unknown> = { _lmWindowBlur: false, play: true, pause: false, _lmLastCursorAt: 0, sendPosition() { wiSentPos++; } };
    const wiLm: Record<string, unknown> = {
        clientX: 100, clientY: 100, play: true, pause: false, dance: false, lineSplitActive: false, _lmLastCursorAt: 0,
        getCursorPosition() { wiCursorUpdates++; },
        setScanTrickLMB(v: boolean) { wiLmbCalls.push(v); },
        releaseScanTrickInput() { }, stopLineSplit() { },
        sendPosition() { wiSentPos++; }
    };
    const wiCtx: Record<string, unknown> = {
        console, Number, navigator: { userAgent: 'Chrome' }, performance: { now: () => 1 },
        document: { body: {}, addEventListener() { } },
        LM_TOUCH_CONTROLS: false, LM_IS_MOBILE: false,
        lmIsEmulatedMouse: (ev: { isTrusted?: boolean }) => !!ev.isTrusted,
        legendmod: wiLm, application: wiApp, autoPlay: false, multiboxPlayerEnabled: 0, multiboxFollowMouse: false,
        followStraight: false,
        lmMbFocused: () => wiLm,
        lmNetTick: { RANK_MAIN: 0, add: (fn: () => void) => { wiTickFn = fn; return 1; }, remove() { } },
        addEventListener: (t: string, fn: (e: Record<string, unknown>) => void) => { (wiOn[t] = wiOn[t] || []).push(fn); },
        _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d))
    };
    wiCtx['window'] = wiCtx;
    vm.createContext(wiCtx);
    vm.runInContext(wiSrc2, wiCtx);
    (wiLm['init'] as () => void).call(wiLm);

    /* render-scene-gate.js canvas.onmousemove binding */
    const rsgInitCanvas = sourceAst.symbols(rsgSrc, 'render-scene-gate.js').members('setCanvas');
    const rsgCanvas: Record<string, unknown> = { width: 100, height: 100, style: {}, getContext: () => ({}) };
    let rsgCursorUpdates = 0;
    const rsgLm: Record<string, unknown> = {
        clientX: 100, clientY: 100, canvas: rsgCanvas,
        initOverlayCanvas() { }, resetDeathScreen() { },
        getCursorPosition() { rsgCursorUpdates++; }
    };
    const rsgApp: Record<string, unknown> = { _lmWindowBlur: true };
    const rsgCtx: Record<string, unknown> = {
        LM: rsgLm, application: rsgApp, innerWidth: 800, innerHeight: 600,
        LM_TOUCH_CONTROLS: false, LM_IS_MOBILE: false,
        document: { getElementById: () => rsgCanvas }
    };
    rsgCtx['window'] = rsgCtx;
    vm.createContext(rsgCtx);
    vm.runInContext('var _rsgTest = {' + rsgInitCanvas + '}; _rsgTest.setCanvas.call(LM);', rsgCtx);
    (rsgCanvas['onmousemove'] as (e: Record<string, unknown>) => void)({ clientX: 999, clientY: 888, isTrusted: true });
    const canvasBlurSteers = rsgLm['clientX'] === 999 && rsgLm['clientY'] === 888 && rsgCursorUpdates === 1;
    rsgApp['_lmWindowBlur'] = false;
    (rsgCanvas['onmousemove'] as (e: Record<string, unknown>) => void)({ clientX: 444, clientY: 555, isTrusted: true });
    const canvasFocusSteers = rsgLm['clientX'] === 444 && rsgLm['clientY'] === 555 && rsgCursorUpdates === 2;

    wiApp['_lmWindowBlur'] = true; wiLm['play'] = true; wiLm['pause'] = false;
    (wiOn['mousemove'] || []).forEach((f) => f({ clientX: 999, clientY: 888, isTrusted: true }));
    const moveSteersWhileBlur = wiLm['clientX'] === 999 && wiLm['clientY'] === 888 && wiCursorUpdates === 1 && canvasBlurSteers && canvasFocusSteers;
    wiTickFn();
    const tickSendsWhileBlur = wiSentPos === 1;
    wiLm['pause'] = true; wiTickFn(); wiLm['pause'] = false;
    wiCtx['autoPlay'] = true; wiTickFn(); wiCtx['autoPlay'] = false;
    wiLm['play'] = false; wiTickFn(); wiLm['play'] = true;
    const exceptionsRunWhileBlur = wiSentPos === 4;
    /* Mobile emulated touch mousedown must not move cursor away from joystick */
    wiCtx['LM_IS_MOBILE'] = true;
    (wiOn['mousedown'] || []).forEach((f) => f({ button: 0, clientX: 777, clientY: 666, isTrusted: true }));
    const mobileTapIgnored = wiLm['clientX'] === 999 && wiLm['clientY'] === 888 && wiCursorUpdates === 1 && wiLmbCalls.length === 0;
    wiCtx['LM_IS_MOBILE'] = false;
    (wiOn['mousedown'] || []).forEach((f) => f({ button: 0, clientX: 320, clientY: 240 })); /* desktop focus click records coords without LMB scan trick */
    const focusClickOk = mobileTapIgnored && wiLm['clientX'] === 320 && wiLm['clientY'] === 240 && wiCursorUpdates === 2 && wiLmbCalls.length === 0;
    wiApp['_lmWindowBlur'] = false;
    (wiOn['mousemove'] || []).forEach((f) => f({ clientX: 400, clientY: 300, isTrusted: true }));
    wiTickFn();
    const restoredOnFocus = wiLm['clientX'] === 400 && wiCursorUpdates === 3 && wiSentPos === 5;

    /* 3. ws-aim-auth.js: blurred P1 keeps sending its cursor aim (periodic at the normal 40 ms rate, not the 1 s hold
     * keepalive, and actions) and Keep moving follows it; Dance / Follow Straight / Pause / Autoplay / Inactive P1 intact */
    const waSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'world', 'ws-aim-auth.js'), 'utf8');
    let waSent: Array<[number, number]> = [];
    const waApp: Record<string, unknown> = { _lmWindowBlur: false };
    const waLm: Record<string, unknown> = {
        play: true, pause: false, dance: false, lineSplitActive: false,
        socket: {}, _connectSeq: 1, _lmLife: 1, protocolKey: 9,
        cursorX: 250, cursorY: 350, playerX: 100, playerY: 200, viewXTrue: 100, viewYTrue: 200, targetX: 111, targetY: 222,
        vector: [[false, false]], vnr: 0, serverType: 'agario', integrity: false,
        isSocketOpen: () => true, _lmConnIs: () => true, translateX: (x: number) => x, translateY: (y: number) => y,
        createView: (n: number) => new DataView(new ArrayBuffer(n)),
        sendMessage: (v: DataView) => { waSent.push([v.getInt32(1, true), v.getInt32(5, true)]); return true; }
    };
    const waCtx: Record<string, unknown> = {
        console, DataView, ArrayBuffer, Date, Number, Math,
        legendmod: waLm, application: waApp, autoPlay: false, multiboxPlayerEnabled: 0, multiboxFollowMouse: false,
        lockPosition: false, followStraight: false,
        userBots: { startedBots: false, isAlive: false },
        lmAimBackpressure: () => false,
        lmMbInactiveMode: () => 'stay',
        _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d))
    };
    waCtx['window'] = waCtx;
    vm.createContext(waCtx);
    testHelpers.loadActionPolicy(waCtx);
    vm.runInContext(waSrc, waCtx);
    const sendPos = waLm['sendPosition'] as (c?: unknown, t?: unknown, sc?: unknown, p?: boolean, fa?: boolean) => unknown;
    sendPos.call(waLm, undefined, undefined, undefined, false, false); /* seed aim (250, 350) while focused */
    const dxBeforeBlur = waLm['distX'], dyBeforeBlur = waLm['distY'];
    waApp['_lmWindowBlur'] = true;
    waLm['cursorX'] = 9999; waLm['cursorY'] = 8888;
    sendPos.call(waLm, undefined, undefined, undefined, true, false); /* 1st blurred periodic -> sends the cursor aim (9999, 8888) */
    const p1Dedup = sendPos.call(waLm, undefined, undefined, undefined, true, false); /* same aim again within 35 ms: the normal dedup */
    waLm['_lmLastCursorAt'] = Date.now() - 40; /* the next 40 ms tick: the unchanged aim goes out again (no 1 s hold keepalive) */
    sendPos.call(waLm, undefined, undefined, undefined, true, false);
    const p1ActRet = sendPos.call(waLm, undefined, undefined, undefined, false, true); /* action goes toward the cursor */
    const p1KeepsMovingOk = waSent.length === 4 &&
        waSent[1]![0] === 9999 && waSent[1]![1] === 8888 &&
        waSent[2]![0] === 9999 && waSent[2]![1] === 8888 &&
        waSent[3]![0] === 9999 && waSent[3]![1] === 8888 &&
        p1Dedup === undefined && p1ActRet === 'sent' &&
        waLm['distX'] === 9999 - 100 && waLm['distY'] === 8888 - 200 && waLm['distX'] !== dxBeforeBlur && waLm['distY'] !== dyBeforeBlur;
    waCtx['followStraight'] = true; waLm['cursorX'] = 600; waLm['cursorY'] = 200;
    sendPos.call(waLm, undefined, undefined, undefined, false, false);
    const p1LinedOk = waSent.length === 5 && waSent[4]![0] > 1000 && waSent[4]![1] === 200;
    waCtx['followStraight'] = false;
    waLm['pause'] = true; sendPos.call(waLm, undefined, undefined, undefined, false, false); waLm['pause'] = false;
    waCtx['autoPlay'] = true; sendPos.call(waLm, { x: 55, y: 66 }, null, false, false, false); waCtx['autoPlay'] = false;
    waCtx['multiboxPlayerEnabled'] = 1; sendPos.call(waLm, undefined, undefined, undefined, false, false); waCtx['multiboxPlayerEnabled'] = 0;
    const waNonMouseIntact = p1LinedOk && waSent.length === 8;
    waApp['_lmWindowBlur'] = false;
    waLm['cursorX'] = 500; waLm['cursorY'] = 600;
    sendPos.call(waLm, undefined, undefined, undefined, false, false);
    const waResumed = waSent.length === 9 && waSent[8]![0] === 500 && waSent[8]![1] === 600;

    /* 4. spect/unit-send.js: _lmAimSend keeps steering the active Multibox unit toward the cursor while blurred, keeps Dance/Follow Straight/Pause/Spectate intact */
    const usSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'spect', 'unit-send.js'), 'utf8');
    function UsCtor() { }
    UsCtor.prototype = {};
    const usSent: Array<[number, number]> = [];
    const usApp: Record<string, unknown> = { _lmWindowBlur: false };
    const usLm: Record<string, unknown> = { cursorX: 777, cursorY: 888, pause: false, dance: false, lineSplitActive: false };
    let capTick: (() => void) | null = null;
    const usCtx: Record<string, unknown> = {
        console, Number, Math, Date,
        Spect: UsCtor, legendmod: usLm, application: usApp,
        followStraight: false, lockPosition: false, multiboxPlayerEnabled: 1, multiboxFollowMouse: false,
        lmAimBackpressure: () => false,
        lmNetTick: { add: (fn: () => void) => { capTick = fn; return 1; }, remove() { }, RANK_SPECT: 1 },
        _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d))
    };
    usCtx['window'] = usCtx;
    vm.createContext(usCtx);
    testHelpers.loadActionPolicy(usCtx);
    vm.runInContext(usSrc, usCtx);
    const uUnit = Object.assign(new (UsCtor as unknown as { new(): Record<string, unknown> })(), {
        player: true, active: true, number: 1, playerX: 100, playerY: 200, _lmLife: 1, _lmCentreLife: 1,
        distX: 40, distY: 50,
        transformReady: () => true, _lmCentreOk: () => true,
        convertX: (x: number) => x, convertY: (y: number) => y,
        rawToWorldX: (x: number) => x, rawToWorldY: (y: number) => y,
        sendPosition: (x: number, y: number) => { usSent.push([x, y]); return true; }
    });
    const aimSendFn = uUnit['_lmAimSend'] as () => boolean;
    usApp['_lmWindowBlur'] = true;
    const mbSteersBlur = aimSendFn.call(uUnit) === true && usSent.length === 1 && usSent[0]![0] === 777 && usSent[0]![1] === 888;
    usLm['dance'] = true; const mbDanceRes = aimSendFn.call(uUnit) === true && usSent.length === 2 && (Math.abs(usSent[1]![0] - 100) > 1000 || Math.abs(usSent[1]![1] - 200) > 1000); usLm['dance'] = false;
    usCtx['followStraight'] = true; usLm['cursorX'] = 600; usLm['cursorY'] = 200;
    const mbStraightRes = aimSendFn.call(uUnit) === true && usSent.length === 3 && usSent[2]![0] > 1000 && usSent[2]![1] === 200;
    usCtx['followStraight'] = false; usLm['cursorX'] = 777; usLm['cursorY'] = 888;
    const mbLinedOk = mbDanceRes && mbStraightRes;
    usLm['pause'] = true; const mbPausedOk = aimSendFn.call(uUnit) === true && usSent.length === 4; usLm['pause'] = false;
    uUnit.player = false; uUnit['isFreeSpectate'] = true; uUnit.number = 2;
    const mbSpecOk = aimSendFn.call(uUnit) === true && usSent.length === 5;
    usLm['pause'] = true;
    const mbSpecPauseOk = aimSendFn.call(uUnit) === true && usSent.length === 6 && usSent[5]![0] === 777 && usSent[5]![1] === 888;
    (uUnit['sendCursor'] as () => void).call(uUnit);
    if (capTick) (capTick as () => void)();
    const mbSpecCursorPauseOk = usSent.length === 7 && usSent[6]![0] === 777 && usSent[6]![1] === 888;
    usLm['pause'] = false; uUnit['isFreeSpectate'] = false; uUnit.player = true; uUnit.number = 1;
    usApp['_lmWindowBlur'] = false;
    const mbResumed = aimSendFn.call(uUnit) === true && usSent.length === 8 && usSent[7]![0] === 777 && usSent[7]![1] === 888;

    check('#186 NO FOCUS: blur shows the HUD only, P1/Multibox keep moving and sending at the normal rate across global & canvas listeners, preserves Dance/Follow Straight, Pause/Autoplay/Inactive/Spectate & mobile emulated touch guards',
        ignoreInnerBlur && winBlurOk && winFocusOk &&
        moveSteersWhileBlur && tickSendsWhileBlur && exceptionsRunWhileBlur && focusClickOk && restoredOnFocus &&
        p1KeepsMovingOk && waNonMouseIntact && waResumed &&
        mbSteersBlur && mbLinedOk && mbPausedOk && mbSpecOk && mbSpecPauseOk && mbSpecCursorPauseOk && mbResumed,
        JSON.stringify({
            ignoreInnerBlur, winBlurOk, winFocusOk,
            canvasBlurSteers, canvasFocusSteers, mobileTapIgnored,
            moveSteersWhileBlur, tickSendsWhileBlur, exceptionsRunWhileBlur, focusClickOk, restoredOnFocus,
            p1KeepsMovingOk, p1LinedOk, waNonMouseIntact, waResumed,
            mbSteersBlur, mbLinedOk, mbPausedOk, mbSpecOk, mbSpecPauseOk, mbSpecCursorPauseOk, mbResumed
        }));
}

/* #186 MB-VP01/02 & MB-GO02: dead P1/unit excluded from viewports & stale P1 World Spectate pan suppressed while P2 lives; P2 spawn holds dead P1 */
if (groups.on()) {
    const r2Src = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'render', 'render-2d-map.js'), 'utf8');
    const eachViewSym = sourceAst.symbols(r2Src, 'render-2d-map.js').members('_lmEachView');
    const emitted: string[] = [];
    const r2Lm = {
        multiBoxPlayerExists: true, play: false,
        srvViewMinX: 0, srvViewMinY: 0, srvViewMaxX: 100, srvViewMaxY: 100,
        srvViewTime: Date.now(), _lmBorderKX: 1, _lmBorderKY: 1
    };
    const r2Ctx: Record<string, unknown> = {
        console, Number, Date, Object,
        defaultSettings: { bordersColor: '#fff' },
        LM: r2Lm,
        legendmod: r2Lm,
        spects: [
            { number: 1, player: true, active: false, playerCellIDs: [5], playerX: 10, playerY: 10, playerSize: 100 },
            { number: 2, player: true, active: true, playerCellIDs: [6], playerX: 200, playerY: 200, playerSize: 100 }
        ],
        lmMbSlotOf: (sp: { number: number }) => sp.number + 1,
        lmMbSlotColor: () => '#0f0',
        lmMbMainHeld: () => false,
        lmServerViewSize: () => [500, 500],
        lmPlayerViewScale: () => 1
    };
    r2Ctx['window'] = r2Ctx;
    vm.createContext(r2Ctx);
    vm.runInContext('var obj = ({ ' + eachViewSym + ', _lmConnFoodBoxes: function() { return {}; } });', r2Ctx);
    (r2Ctx['obj'] as { _lmEachView(fn: (n: string) => void): void })._lmEachView((n) => emitted.push(n));
    const vpOk = emitted.length === 1 && emitted[0] === 'P3 est.';

    /* Dead P1 with _isWorldSpectating does NOT pan/override camera while lmMbLiving() > 0 */
    const rfPan = block(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'render', 'render-frame.js'), 'utf8').replace(/\r\n/g, '\n'),
        'var _mbAlive = typeof lmMbLiving ===');
    let panAlive = NaN, panAllDead = NaN;
    if (rfPan) {
        const panTest = vm.runInNewContext(testHelpers.coordSpacesSource() + '(function(LM, window, lmMbLiving, _lmF) { var targetCamX = 0, targetCamY = 0; ' + rfPan + ' return LM._worldSpecPanX; })', {}) as
            (this: object, l: object, w: object, liv: () => number, f: number) => number;
        const makeLm = () => ({ _isWorldSpectating: true, isLegendWorld: true, play: false, clientX: 1900, clientY: 540, _worldSpecPanX: 0, _worldSpecPanY: 0, _lmPointerOut: false });
        panAlive = panTest.call({ canvasWidth: 1920, canvasHeight: 1080 }, makeLm(), { innerWidth: 1920, innerHeight: 1080 }, () => 1, 1);
        panAllDead = panTest.call({ canvasWidth: 1920, canvasHeight: 1080 }, makeLm(), { innerWidth: 1920, innerHeight: 1080 }, () => 0, 1);
    }

    /* P1 dying before P2 spawns: unit-own holds dead P1 cleanly on P2's own-cell activation */
    const uoSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'spect', 'unit-own.js'), 'utf8');
    const uoState = { resets: 0, held: false, retired: 0, atRetire: '' };
    const uoCtx: Record<string, unknown> = {
        console: { log() { }, warn() { } }, Date, Number,
        Spect: { prototype: {} },
        mainPlayerDeadMbActive: false,
        profiles: [],
        lmUnitProfileIdx: () => 0,
        lmSpectIdx: () => ({ push() { } }),
        legendmod: {
            gameMode: ':ffa',
            play: false, playerCellsMulti: [],
            /* #253 ROOT-A02-03: what the life start's first effect finds (its life and written step) */
            _lmGameOverCard: { retire() { uoState.retired++; uoState.atRetire = 'life ' + String(uoInst['_lmLife']) + ' synced ' + String(uoInst['synced']); } },
            _lmElGameOverCancel() { },
            _lmWorldReset: (scope: string) => { if (scope === 'main-only') uoState.resets++; }
        },
        application: { _lmMmView: { at: 999 } },
        lmMbPlayers: {
            ST: { ALIVE: 'alive' },
            unitCan: () => true,
            setMainHeld: (v: boolean) => { uoState.held = v; uoCtx['mainPlayerDeadMbActive'] = v; }
        },
        lmCellIndex: { push() { } },
        loadMultiCellSkin() { },
        lmTimeAlive() { },
        lmMbPlayerEvent() { },
        _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d))
    };
    uoCtx['window'] = uoCtx;
    vm.createContext(uoCtx);
    vm.runInContext(uoSrc, uoCtx);
    const uoFn = (uoCtx['Spect'] as { prototype: { _lmAdoptOwn(c: unknown): boolean } }).prototype._lmAdoptOwn;
    const uoInst: Record<string, unknown> = {
        number: 1, connectionGeneration: 1, active: false, _lmLife: 0, _lmOwnCells: [], player: true,
        _lmOwnsId: () => true,
        getOwnPlayerCells: () => [],
        _lmClearElStartupTimer() { }, _lmUnitSync(why: string) { uoInst['synced'] = why; }, sendCursor() { }, _lmSyncOwnOrder() { }
    };
    uoFn.call(uoInst, { id: 101, spectator: 1, _lmGen: 1, targetNick: '', skin: '' });
    const uoMmAt = (uoCtx['application'] as { _lmMmView: { at: number } })._lmMmView.at;
    const lateSpawnHoldsOk = uoInst['active'] === true && uoState.resets === 1 && uoState.held === true && uoState.retired === 1 && uoMmAt === 0;

    check('#186 MB-VP01/02 + render-frame + unit-own: dead P1 & inactive unit excluded from _lmEachView, stale world-spectate pan skipped while unit lives, P2 spawn holds dead P1',
        vpOk && panAlive === 0 && panAllDead > 0 && lateSpawnHoldsOk,
        JSON.stringify({ emitted, vpOk, panAlive, panAllDead, lateSpawnHoldsOk }));
    check('#253 ROOT-A02-03: a unit\'s life start commits its new life and written state (own cell) before its effects (the game-over card retire: ' + uoState.atRetire + ')',
        uoState.atRetire === 'life 1 synced own cell', uoState.atRetire);
}

/* #186 MB-R01..R05 focused lifecycle regression coverage */
if (groups.on()) {
    /* MB-R01 superseding P1 pending focus when user chooses P3, and immediate switch when no survivor lives */
    const e3 = env({ focus: 1, mainAlive: true, units: 2, slots: true });
    p1Lobby(e3.ctx);
    e3.unit(1).active = true;
    const u3 = e3.unit(2);
    u3.active = false; u3.socket = { readyState: 1 }; u3.connectionGeneration = 1; u3.connectionOpened = true; u3.player = true;
    e3.ctx.defaultmapsettings = { autoResp: false, mbAutoRespawn: false };
    e3.ctx.application.mbSelectPlayer(1); /* Tab/roster asks dead P1 to spawn while P2 lives */
    const p2Kept = e3.ctx.multiboxPlayerEnabled === 1 && e3.ctx.lmMbPlayers.p1Pending() === true;
    e3.ctx.application.mbSelectPlayer(3); /* user supersedes with P3 before P1 spawns */
    e3.ctx.legendmod.play = true;
    e3.ctx.legendmod._lmLife = (e3.ctx.legendmod._lmLife || 0) + 1;
    e3.ctx.legendmod.playerCells = [{}];
    const settledAfterSupersede = e3.ctx.lmMbPlayers.settleP1Focus();
    const eNoSurv = env({ focus: 1, mainAlive: false, units: 1, slots: true });
    p1Lobby(eNoSurv.ctx);
    eNoSurv.unit(1).active = false;
    eNoSurv.ctx.application.mbSelectPlayer(1);
    check('#186 MB-R01: living survivor keeps control while P1 spawns, supersede cancels P1 focus claim, dead-only switches immediately',
        p2Kept && !settledAfterSupersede && eNoSurv.ctx.multiboxPlayerEnabled === null,
        JSON.stringify({ p2Kept, settledAfterSupersede, noSurvFocus: eNoSurv.ctx.multiboxPlayerEnabled }));

    /* MB-R02: disabling autoResp or mbAutoRespawn cancels pending auto-respawn timers and immediately syncs DEAD_IDLE (0 stateDrift) */
    const e02 = env({ focus: null, mainAlive: true, units: 1, slots: true });
    const u02 = e02.unit(1);
    const ST02 = e02.ctx.lmMbPlayers.ST!;
    u02.socket = { readyState: 1 }; u02.connectionOpened = true; u02.connectionGeneration = 1; u02.reconnectTimer = null;
    e02.ctx.lmMbPlayers.unitTo!(u02, ST02['CONNECTING'], 'add');
    e02.ctx.lmMbPlayers.unitTo!(u02, ST02['LOBBY'], 'socket open');
    u02.active = true; u02._lmHasSpawned = true; u02._lmLife = 1;
    e02.ctx.lmMbPlayers.unitTo!(u02, ST02['ALIVE'], 'own cell');
    u02.active = false; u02._lmDeadIdle = false; u02._lmRespKind = 'auto'; u02._lmAutoRespTimer = 999;
    u02._lmCancelAutoResp = () => { u02._lmAutoRespTimer = null; u02._lmRespKind = ''; };
    e02.ctx.lmMbPlayers.unitTo!(u02, ST02['RESPAWN_REQUESTED'], 'death');
    e02.ctx.defaultmapsettings = { autoResp: true, mbAutoRespawn: true };
    const menuSrc = fs.readFileSync('LMexpress/engine/core/app/app-menu.js', 'utf8');
    const setSettingsBody = sourceAst.symbols(menuSrc, 'app-menu.js').symbol('setSettings');
    const menuRec = e02.ctx as unknown as Record<string, unknown>;
    menuRec['lmEffectiveAutoRespawn'] = () => (e02.ctx.defaultmapsettings as { autoResp: boolean; mbAutoRespawn: boolean }).autoResp && (e02.ctx.defaultmapsettings as { autoResp: boolean; mbAutoRespawn: boolean }).mbAutoRespawn;
    menuRec['LM_SETTINGS_DEFAULTS'] = { autoResp: false, mbAutoRespawn: false };
    menuRec['lmSettingValue'] = (_k: string, v: unknown) => v;
    /* setting-writer.js lmSettingWrite (#232 ARCH-01), the one write setSettings makes: here only the write */
    menuRec['lmSettingWrite'] = (k: string, v: unknown) => {
        const s = e02.ctx.defaultmapsettings as Record<string, unknown>, p = s[k];
        s[k] = v;
        return { key: k, value: v, previous: p, same: p === v };
    };
    menuRec['ogario'] = {};
    menuRec['lmT'] = (k: string) => k;
    vm.runInContext('var appMenuTest = { setAutoResp() {}, _lmOptionUi() {}, _lmSettingsSaveSoon() {}, saveSettings() {},\n' + setSettingsBody + ' };', e02.ctx);
    (menuRec['appMenuTest'] as { setSettings(id: string, val: boolean): void }).setSettings('autoResp', false);
    const driftAfterCancel = e02.ctx.lmMbPlayers.stateDrift();
    const stateAfterCancel = e02.ctx.lmMbPlayers.stateName!(u02);
    check('#186 MB-R02: disabling Auto-respawn cancels pending auto-respawn timer and syncs unit back to DEAD_IDLE with 0 drift',
        u02._lmAutoRespTimer === null && u02._lmRespKind === '' && stateAfterCancel === 'DEAD_IDLE' && driftAfterCancel === 0,
        JSON.stringify({ timer: u02._lmAutoRespTimer, stateAfterCancel, driftAfterCancel }));
    /* #270 RESP-04: Game Over stats turned off retires an open card (it stayed until its timer or a spawn) */
    let goToggleRetired = 0;
    const goToggleLm = { _lmGameOverCard: { retire() { goToggleRetired++; } } };
    const goPrevLm = menuRec['legendmod'];
    vm.runInContext('window.legendmod = legendmod = __goLm;', Object.assign(e02.ctx, { __goLm: goToggleLm }));
    (menuRec['LM_SETTINGS_DEFAULTS'] as Record<string, boolean>)['gameOverStats'] = false;
    (menuRec['appMenuTest'] as { setSettings(id: string, val: boolean): void }).setSettings('gameOverStats', true);
    const goToggleOn = goToggleRetired;
    (menuRec['appMenuTest'] as { setSettings(id: string, val: boolean): void }).setSettings('gameOverStats', false);
    vm.runInContext('window.legendmod = legendmod = __goPrev;', Object.assign(e02.ctx, { __goPrev: goPrevLm }));
    check('#270 RESP-04: turning Game Over stats off retires the open card; on leaves it',
        goToggleOn === 0 && goToggleRetired === 1, JSON.stringify({ goToggleOn, goToggleRetired }));

    /* MB-R03: partial multibox death still emits gameStats once while suppressing modal, even if P2 dies afterward */
    const mrSrc = fs.readFileSync('LMexpress/engine/core/ui/match-results.js', 'utf8');
    const emittedStats: Array<Record<string, unknown>> = [];
    let modalCreated = 0, scopeMode: 'unit' | 'all' = 'unit';
    const mrLm: Record<string, unknown> = {
        _connectSeq: 7, socket: {}, _lmLife: 3, _lmPartialDeathLife: 3, play: false
    };
    const mrCtx: Record<string, unknown> = {
        window: null, legendmod: mrLm,
        defaultmapsettings: { gameOverStats: true, autoResp: false },
        lmDeathScope: () => scopeMode,
        LMEvents: { _has: () => true, emit: (_ev: string, d: Record<string, unknown>) => emittedStats.push(d) },
        lmT: (k: string) => k,
        _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)),
        document: { createElement: () => { modalCreated++; return { innerHTML: '', firstChild: {} }; }, getElementById: () => null, body: { appendChild() { } } },
        setTimeout, clearTimeout
    };
    mrCtx['window'] = mrCtx;
    vm.createContext(mrCtx);
    vm.runInContext(mrSrc, mrCtx);
    const statsPayload = { playersEaten: 2, topPosition: 4, highestMass: 1200, finalMass: 900, timeTotal: 45 };
    (mrLm as { showSessionStats(u: unknown): void }).showSessionStats(statsPayload);
    scopeMode = 'all'; /* P2 died before delayed retry or duplicate packet */
    (mrLm as { showSessionStats(u: unknown): void }).showSessionStats(statsPayload);
    check('#186 MB-R03: partial multibox death still emits gameStats once per life without opening Game Over modal, even after last survivor dies',
        emittedStats.length === 1 && (emittedStats[0]['highestMass'] === 1200) && modalCreated === 0,
        JSON.stringify({ emitted: emittedStats.length, modalCreated }));

    /* MB-R05: running EL death cinematic is immediately cancelled when P2 first own cell activates in _lmAdoptOwn */
    const fxSrc = fs.readFileSync('LMexpress/engine/core/render/render-pixi-deathfx.js', 'utf8');
    let clearedRects = 0;
    const fxCtx: Record<string, unknown> = {
        window: null, document: { createElement: () => ({ getContext: () => ({}) }) },
        defaultmapsettings: {}, legendmod: { expandingLandSprites: {} },
        drawRender: { overlayCanvas: { width: 100, height: 100 }, overlayCtx: { clearRect: () => { clearedRects++; } } },
        requestAnimationFrame: () => 0, Date, Math, Array, Object, Number, String, Boolean
    };
    fxCtx['window'] = fxCtx;
    vm.createContext(fxCtx);
    vm.runInContext(fxSrc, fxCtx);
    {
        /* #270 combination: Expanding Land's death cinematic x No colors / No skins: its pieces have the grey and no skin
         * the cells had while playing (lmBodyColorOverride, lmSkinsShown); with both off, the cell's colour and skin */
        const fxMs = fxCtx['defaultmapsettings'] as Record<string, unknown>;
        Object.assign(fxCtx, {
            application: { getCustomSkin: () => ({ naturalWidth: 10, width: 10 }) },
            lmBodyColorOverride: () => (fxMs['noColors'] ? '#808080' : null),
            lmSkinsShown: () => !fxMs['noSkins']
        });
        const snap = fxCtx['_elScreenSnapshotForCell'] as (c: unknown, r: unknown) => { color: string; skinNode: unknown } | null;
        const cell = { id: 1, x: 0, y: 0, size: 50, color: '#ff0000', targetNick: 'me', skin: '', isPlayerCell: true };
        const view = { scale: 1, camX: 0, camY: 0, canvasWidth: 100, canvasHeight: 100 };
        fxMs['noColors'] = true; fxMs['noSkins'] = true;
        const hidden = snap(cell, view);
        fxMs['noColors'] = false; fxMs['noSkins'] = false;
        const shown = snap(cell, view);
        check('#270 EL death cinematic x No colors / No skins: the pieces are grey without a skin as the cells were; with both off, their colour and skin',
            !!hidden && hidden.color === '#808080' && hidden.skinNode === null && !!shown && shown.color === '#ff0000' && shown.skinNode !== null,
            JSON.stringify({ hidden: hidden && { c: hidden.color, s: !!hidden.skinNode }, shown: shown && { c: shown.color, s: !!shown.skinNode } }));
        delete fxCtx['application']; delete fxCtx['lmBodyColorOverride']; delete fxCtx['lmSkinsShown'];
    }
    fxCtx['_elDeathVisual'] = { active: true, startTime: 100, duration: 1500 };
    fxCtx['_screenShakeStart'] = 100;
    fxCtx['_elDeathUiLockedUntil'] = Date.now() + 2000;
    const uo05Ctx: Record<string, unknown> = {
        window: null, Spect: function () { }, spects: [],
        legendmod: { play: false, _lmWorldReset() { }, _lmElGameOverCancel() { } },
        lmMbPlayers: { setMainHeld() { } },
        drawRender: fxCtx['drawRender'],
        lmClearElDeathEffects: fxCtx['lmClearElDeathEffects'],
        lmSpectIdx: () => ({ push() { } }),
        lmCellIndex: { push() { } },
        loadMultiCellSkin() { },
        lmTimeAlive() { },
        lmMbPlayerEvent() { },
        profiles: [],
        lmUnitProfileIdx: () => 0,
        lmSetMbUnit() { }, _elGameOverStatsTimer: 123, clearTimeout() { },
        application: { _lmMmView: { at: 50 }, showMenu() { } },
        _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)),
        Date, Math, Array, Object, Number
    };
    uo05Ctx['window'] = uo05Ctx;
    vm.createContext(uo05Ctx);
    vm.runInContext(fs.readFileSync('LMexpress/engine/spect/unit-own.js', 'utf8'), uo05Ctx);
    const uo05Inst: Record<string, unknown> = {
        number: 1, connectionGeneration: 1, active: false, _lmLife: 0, _lmOwnCells: [], player: true,
        _lmOwnsId: () => true, getOwnPlayerCells: () => [],
        _lmClearElStartupTimer() { }, _lmUnitSync() { }, sendCursor() { }, _lmSyncOwnOrder() { }
    };
    (uo05Ctx['Spect'] as { prototype: { _lmAdoptOwn(c: unknown): boolean } }).prototype._lmAdoptOwn.call(uo05Inst, { id: 202, spectator: 1, _lmGen: 1, targetNick: '', skin: '' });
    check('#186 MB-R05: P2 activation immediately cancels running Expanding Land death visual, screen shake, overlay canvas and UI lock',
        fxCtx['_elDeathVisual'] === null && fxCtx['_screenShakeStart'] === 0 && fxCtx['_elDeathUiLockedUntil'] === 0 && clearedRects === 1,
        JSON.stringify({ vis: fxCtx['_elDeathVisual'], shake: fxCtx['_screenShakeStart'], lock: fxCtx['_elDeathUiLockedUntil'], clearedRects }));
    /* #253 A1-09: the death UI lock's one owner (lmElDeathUiLock): a new death sets it to the
     * cinematic's end, the cinematic keeps a later lock, release clears it */
    const uiLock = fxCtx['lmElDeathUiLock'] as { acquire(now: number, keepLonger: boolean): void; release(): void } | undefined;
    const lockAt: number[] = [];
    if (uiLock) {
        uiLock.acquire(1000, false); lockAt.push(Number(fxCtx['_elDeathUiLockedUntil']));
        uiLock.acquire(500, true); lockAt.push(Number(fxCtx['_elDeathUiLockedUntil']));
        uiLock.acquire(500, false); lockAt.push(Number(fxCtx['_elDeathUiLockedUntil']));
        uiLock.release(); lockAt.push(Number(fxCtx['_elDeathUiLockedUntil']));
    }
    check('#253 A1-09: lmElDeathUiLock acquires the Expanding Land death UI lock for the cinematic (650 ms), keeps a later one on request, releases it (' + lockAt.join() + ')',
        lockAt.join() === '1650,1650,1150,0', lockAt.join());

    /* the death burst of the same script (_spawnDeathBurst): 10 fragments of the victim's colour (grey without one) at
     * the death point, none with reduced motion or with death particles off; Dying Light gives its palette, a virus
     * (keepColour) keeps its own; at most 300 live fragments. Its picture (_getParticleBlob): one canvas per colour */
    const fxMs = fxCtx['defaultmapsettings'] as Record<string, unknown>;
    const fxParts = fxCtx['_deathParticles'] as Array<{ x: number; y: number; r: number; color: string }>;
    const burst = fxCtx['_spawnDeathBurst'] as (x: number, y: number, size: number, color: string, keep?: boolean) => void;
    Object.assign(fxCtx, { _lmDl: false, _lmDlApi: null });
    const burstN = (f: () => void): Array<{ x: number; y: number; r: number; color: string }> => { fxParts.length = 0; f(); return fxParts.slice(); };
    const offN = burstN(() => { fxMs['deathParticles'] = false; burst(10, 20, 100, '#ff0000'); }).length;
    const reducedN = burstN(() => { Object.assign(fxMs, { deathParticles: true, reducedMotion: true }); burst(10, 20, 100, '#ff0000'); }).length;
    fxMs['reducedMotion'] = false;
    const red = burstN(() => burst(10, 20, 100, '#ff0000'));
    const grey = burstN(() => burst(0, 0, 50, ''));
    Object.assign(fxCtx, { _lmDl: true, _lmDlApi: { particlePalette: () => ['#a', '#b'] } });
    const dl = burstN(() => burst(0, 0, 50, '#ff0000')), virus = burstN(() => burst(0, 0, 50, '#33ff33', true));
    Object.assign(fxCtx, { _lmDl: false, _lmDlApi: null });
    const capped = burstN(() => { for (let i = 0; i < 40; i++) burst(i, i, 50, '#ff0000'); }).length;
    let blobsMade = 0;
    fxCtx['document'] = { createElement: () => { blobsMade++; return { getContext: () => ({ createRadialGradient: () => ({ addColorStop() { } }), beginPath() { }, arc() { }, fill() { } }) }; } };
    const blob = fxCtx['_getParticleBlob'] as (c: string) => object;
    const blobOk = blob('#123456') === blob('#123456') && blob('#654321') !== blob('#123456') && blobsMade === 2;
    const burstOk = offN === 0 && reducedN === 0 && red.length === 10 && red.every((p) => p.x === 10 && p.y === 20 && p.color === '#ff0000' && p.r >= 10.8 - 1e-9 && p.r <= 25.2 + 1e-9) &&
        grey.length === 10 && grey.every((p) => p.color === '#808080') && dl.map((p) => p.color).join('').slice(0, 8) === '#a#b#a#b' &&
        virus.every((p) => p.color === '#33ff33') && capped === 300 && blobOk;
    check('death burst: 10 fragments of the victim colour at the death point (grey without one), none with reduced motion or death particles off; Dying Light palette, a virus keeps its colour; at most 300; one blob canvas per colour',
        burstOk, JSON.stringify({ offN, reducedN, red: red.length, grey: grey.length, dl: dl.map((p) => p.color), capped, blobsMade }));

    /* the PixiJS fallback chain (the real _lmPixiChain, _lmPixiKind, _lmGl2Ok and _lmPixiFailStep of render-pixi-init.js):
     * WebGPU when chosen, then WebGL2 when the device has it, the PixiJS canvas backend always last; a failed backend
     * is made again once, a timed-out or unsupported one is not; a library that did not load ends the chain. WebGL2 is
     * asked once per page (the scratch context let go), and a lost context keeps WebGL2 in the chain */
    {
        const piSrc = fs.readFileSync('LMexpress/engine/core/render/render-pixi-init.js', 'utf8').replace(/\r\n/g, '\n');
        let pref = 'webgl', gl2 = true, probes = 0, letGo = 0;
        const cg: Record<string, unknown> = {
            lmRenderBackendPref: () => pref,
            document: { createElement: () => ({ getContext: (k: string) => { probes++; return k === 'webgl2' && gl2 ? { getExtension: () => ({ loseContext() { letGo++; } }) } : null; } }) }
        };
        vm.createContext(cg);
        type Chain = { _lmGlLost?: boolean; _lmPixiChain(): string[]; _lmPixiKind(): string; _lmPixiFailStep(P: object): string };
        const chainSrc = '({' + ['_lmPixiChain() {', '_lmPixiKind() {', '_lmGl2Ok() {', '_lmPixiFailStep(P) {'].map((h) => testHelpers.needBlock(piSrc, h, 'render-pixi-init.js')).join(',\n') + '})';
        const mkChain = (p: string, has: boolean, lostBefore?: boolean): Chain => {
            pref = p; gl2 = has;
            const c = vm.runInContext(chainSrc, cg) as Chain;
            if (lostBefore) c._lmGlLost = true;
            return c;
        };
        const chainOf = (p: string, has: boolean, lostBefore?: boolean): string => mkChain(p, has, lostBefore)._lmPixiChain().join('>');
        const chains = [chainOf('webgl', true), chainOf('webgpu', true), chainOf('webgpu', false), chainOf('webgl', false), chainOf('canvas', true), chainOf('webgl', false, true)];
        const chainsOk = chains.join(' ') === 'webgl>canvas webgpu>webgl>canvas webgpu>canvas canvas canvas webgl>canvas';
        const probesOk = probes === 4 && letGo === 2;
        const w = mkChain('webgpu', true);
        const walk: string[] = [w._lmPixiKind()];
        for (const P of [{ libOk: true }, { libOk: true }, { libOk: true, timedOut: true }, { libOk: true }, { libOk: true }]) walk.push(w._lmPixiFailStep(P) + ':' + w._lmPixiKind());
        const lib = mkChain('webgl', true), libStep = lib._lmPixiFailStep({ libOk: false }) + ':' + lib._lmPixiKind();
        const uns = mkChain('webgl', true), unsStep = uns._lmPixiFailStep({ libOk: true, unsupported: true }) + ':' + uns._lmPixiKind();
        const walkOk = walk.join(' ') === 'webgpu rebuild:webgpu next:webgl next:canvas rebuild:canvas :' && libStep === ':' && unsStep === 'next:canvas';
        check('PixiJS fallback chain: WebGPU (chosen) > WebGL2 (when the device has it) > canvas backend; one rebuild per backend, a timeout or unsupported backend goes on at once, a missing library ends it; WebGL2 asked once per page',
            chainsOk && probesOk && walkOk, JSON.stringify({ chains, probes, letGo, walk, libStep, unsStep }));
        // DCE-25-A4: real renderer methods with controlled native init and submit boundaries.
        {
            const out: unknown[][] = [];
            const scope: Record<string, unknown> = {
                drawRender: {}, lmRenderBackendPref: () => 'webgpu',
                setTimeout: () => 1, clearTimeout: () => {}, console: { warn() {} },
                lmDiagCode: (...args: unknown[]) => out.push(args),
                _lmMergeDescriptors: (o: object, p: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(p))
            };
            scope['window'] = scope;
            vm.createContext(scope);
            vm.runInContext(piSrc, scope);
            type Fixture = Record<string, unknown>;
            const r = scope['drawRender'] as Fixture & {
                _lmPixiInitBegin(p: Fixture, renderer: object | null): void;
                _lmPixiWaitEnd(p: Fixture): void;
                _lmPixiFlightBlocks(p: Fixture | null, kind: string): boolean;
                _lmPixiFailStep(p: Fixture): string;
                _lmPixiTick(now: number): void;
                _lmPixiKind(): string;
                _lmPixiPresent(): boolean;
                _lmPixiFail(e: unknown, reason?: string): void;
            };
            r['_lmGl2Has'] = true;
            const gpu: Fixture = { state: 'loading', kind: 'webgpu', libOk: true, canvas: {} };
            r['_lmPixiWait'] = gpu;
            r._lmPixiInitBegin(gpu, null);
            const probeReserved = r['_lmPixiInitFlight'] === gpu;
            r._lmPixiInitBegin(gpu, {});
            gpu['timedOut'] = true;
            const timedOutNext = r._lmPixiFailStep(gpu) === 'next' && r._lmPixiKind() === 'canvas';
            delete gpu['timedOut'];
            r._lmPixiWaitEnd(gpu);
            const releasedOther = !r._lmPixiFlightBlocks(null, 'canvas') && r._lmPixiFlightBlocks(null, 'webgl');
            r['_lmPixiStep'] = 0;
            r['_lmPixiSetCanvas'] = () => { r['_lmPixiWait'] = { state: 'idle', kind: r._lmPixiKind() }; return true; };
            r['_lmPixiStart'] = () => r._lmPixiInitBegin(r['_lmPixiWait'] as Fixture, {});
            r._lmPixiTick(10);
            const canvas = r['_lmPixiWait'] as Fixture | null;
            const independent = !!canvas && canvas['kind'] === 'canvas' && r['_lmPixiInitFlight'] === gpu &&
                r['_lmPixiCanvasFlight'] === canvas && r._lmPixiFlightBlocks(null, 'webgl') && r._lmPixiFlightBlocks(null, 'canvas');
            check('DCE-25-A4: hung probe/init retains its native reservation; cancelled or timed-out GPU cannot strand Canvas or start another GPU', probeReserved && timedOutNext && releasedOther && independent,
                JSON.stringify({ probeReserved, timedOutNext, releasedOther, independent }));
            const parent = {};
            const surface = { parentNode: parent, style: { filter: '' } };
            const pixiCanvas = { parentNode: parent as object | null, style: { display: '' } };
            let submits = 0, drops = 0;
            const err = new Error('test submit failure');
            const P: Fixture = { state: 'ready', kind: 'webgl', libOk: true, frameN: 1, frames: 4, canvas: pixiCanvas,
                bridge: { sprite: {} }, stage: {}, renderer: { render() { submits++; throw err; } } };
            Object.assign(r, { canvas: surface, _lmPixi: P, _lmPixiWait: null, _lmPixiStep: 1, _lmPixiRebuilt: true,
                _lmPixiPollLost: () => false, _lmPixiActive: () => true, _lmPxSettle: () => {}, _lmPixiExtras: () => {},
                _lmPixiDrop: () => { drops++; r['_lmPixi'] = null; }, _lmPixiNotice: () => {} });
            const caught = !r._lmPixiPresent() && submits === 1 && P['frames'] === 4 &&
                out.some(a => a[0] === 'caught.render' && a[1] === 'present' && (a[6] as Fixture)['error'] === err) &&
                out.some(a => a[0] === 'render.fallback' && a[1] === 'webgl-frame-error' && (a[3] as Fixture)['rebuilt'] === 'yes');
            check('DCE-25-A4: submission exception keeps original error and runtime fallback reason, not initialization', caught);
            out.length = 0;
            Object.assign(P, { state: 'ready', renderer: { render() { submits++; } } });
            pixiCanvas.parentNode = null;
            Object.assign(r, { _lmPixi: P, _lmPixiStep: 1, _lmPixiRebuilt: false });
            const detached = !r._lmPixiPresent() && submits === 1 && P['frames'] === 4 && surface.style.filter === '' &&
                drops === 2 && out.some(a => a[0] === 'render.fallback' && a[1] === 'webgl-canvas-detached' && (a[3] as Fixture)['cause'] === 'frame-error') &&
                !out.some(a => a[0] === 'caught.render');
            check('DCE-25-A4: detached Pixi canvas is a silent submission failure, leaves Canvas visible and triggers one recovery', detached);
            out.length = 0;
            pixiCanvas.parentNode = parent;
            const replacement = { state: 'ready', frames: 10 };
            Object.assign(P, { state: 'ready', renderer: { render() { submits++; r['_lmPixi'] = replacement; } } });
            Object.assign(r, { _lmPixi: P, _lmPixiStep: 1, _lmPixiRebuilt: false });
            const stale = !r._lmPixiPresent() && r['_lmPixi'] === replacement && replacement.frames === 10 &&
                P['frames'] === 4 && surface.style.filter === '' && drops === 2 && out.length === 0;
            check('DCE-25-A4: obsolete submission cannot count a frame or hide Canvas after synchronous renderer replacement', stale);
        }
        // DCE-25-A4 frame preparation: actual renderFrame + RAF owner, no native GPU or network.
        {
            const out: unknown[][] = [], marks: string[] = [], raf: Array<(ts: number) => void> = [];
            const scopeOut: Array<[number, boolean]> = [];
            const world = { _lmND: { worldApplied: true, worldShown: false } };
            const sc: Record<string, unknown> = {
                drawRender: {}, legendmod: world, application: {}, defaultmapsettings: { fpsLimit: 0 },
                console: { warn() {}, error() {} },
                performance: { now: () => 100, mark: (x: string) => marks.push(x) },
                document: { getElementById: () => null, hidden: false },
                lmWorldFrameStep() {}, requestAnimationFrame: (cb: (ts: number) => void) => raf.push(cb),
                lmDiagCode: (...args: unknown[]) => out.push(args),
                clientProfiler: { recordGrid() {}, freeze: { diagnosticOnly: true, enterScope: (stage: number) => stage,
                    leaveScope: (stage: number, failed?: boolean) => scopeOut.push([stage, !!failed]) } },
                _lmMergeDescriptors: (o: object, p: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(p))
            };
            sc['window'] = sc;
            vm.createContext(sc);
            for (const f of ['render-frame', 'render-2d-overlays']) {
                vm.runInContext(fs.readFileSync('LMexpress/engine/core/render/' + f + '.js', 'utf8'), sc);
            }
            const r = sc['drawRender'] as Record<string, unknown> & { render(ts?: number): void };
            const P = { frames: 0, prepareErr: 0 };
            const sceneErr = new Error('test scene preparation');
            let mode = 'missing', fps = 0, submits = 0, fails = 0, restores = 0, resets = 0;
            const outcomes: string[] = [];
            let depth = 0;
            const ctx = { clearRect() {}, save() { depth++; }, restore() { restores++; depth--; }, scale() {}, translate() {}, reset() { resets++; depth = 0; } };
            Object.assign(r, {
                _lmPixi: P, _lmGlFrameStart() {}, _lmFrameHours() {}, _lmSkinSheetClock() {},
                _lmFrameShake: () => { if (mode === 'early-throw') throw sceneErr; return ''; }, _lmFrameEntrance: () => false, _elEntranceAlpha: 1, _lmFrameLayerCss() {},
                _lmFrameGrid() { if (mode === 'throw') throw sceneErr; return false; },
                _lmFrameBackground() {}, _lmPixiCtxFor: () => null, _lmFrameMapLines() {},
                _lmFrameUnderCells() {}, _lmFrameRemoved() {}, _lmFrameCompact() {}, _lmFrameJelly() {},
                _lmFrameCellScene: () => false, _lmFrameFgPrep: () => false, _lmFrameCells() {},
                _lmVidShownFlush() {}, _lmFrameOverCells() {}, _lmFrameDebug() {}, _lmFramePie: () => null,
                _lmFrameTopOverlay() {}, _lmFrameOverlayOut() {}, _lmFinishRenderTiming() {},
                _lmPaintFrameOverlays: () => 0, _lmPixiBackendOf: () => 'webgl',
                _lmPixiPresent() { if (mode === 'present-fail') return false; submits++; P.frames++; return true; }, _lmPixiFail() { fails++; },
                _lmVidFrameDone: (o: string) => outcomes.push(o), countFps() { fps++; },
                canvasWidth: 100, canvasHeight: 100, dpr: 1, camX: 0, camY: 0, scale: 1
            });
            r.render(1);
            for (let i = 0; i < 3; i++) raf.shift()!(i + 2);
            const missing = submits === 0 && fps === 0 && fails === 0 && !world._lmND.worldShown &&
                outcomes.join() === 'failed,failed,failed,failed' && raf.length === 1;
            check('DCE-25-A4: missing Canvas2D input cannot count as a submitted or first world frame, or rebuild the unrelated GPU backend', missing,
                JSON.stringify({ submits, fps, fails, shown: world._lmND.worldShown, outcomes }));
            r['ctx'] = ctx;
            mode = 'throw';
            raf.shift()!(5);
            const caught = submits === 0 && fps === 0 && !world._lmND.worldShown && outcomes[outcomes.length - 1] === 'failed' &&
                out.some(a => a[0] === 'caught.render' && a[1] === 'frame' && (a[6] as { error?: unknown })?.error === sceneErr) &&
                restores === 2 && resets === 1 && raf.length === 1;
            mode = 'ok';
            raf.shift()!(6);
            const healthy = Number(submits) === 1 && Number(fps) === 1 && world._lmND.worldShown &&
                marks.filter(x => x === 'lm:first-world-frame').length === 1 && outcomes[outcomes.length - 1] === 'submitted' && raf.length === 1;
            check('DCE-25-A4: a thrown scene is not presented, original exception is retained, context restored, next valid frame succeeds', caught && healthy,
                JSON.stringify({ caught, healthy, submits, fps, restores, resets, outcomes, marks }));
            mode = 'present-fail';
            raf.shift()!(7);
            mode = 'ok';
            sc['_lmAfterFrame'] = () => { throw sceneErr; };
            raf.shift()!(8);
            delete sc['_lmAfterFrame'];
            const outer = scopeOut.filter(x => x[0] === 2).map(x => x[1]), present = scopeOut.filter(x => x[0] === 7).map(x => x[1]);
            check('DCE-25-A4: due-frame CPU scope distinguishes missing/throwing/preparation and presentation failure from clean submission; after-frame throw marks outer only',
                outer.join() === 'true,true,true,true,true,false,true,true' && present.join() === 'false,true,false',
                JSON.stringify({ outer, present }));
            // Older Canvas2D implementations have setTransform but no reset(). A transform
            // reset alone cannot pop save() entries when preparation throws before grid painting.
            r['ctx'] = { ...ctx, reset: undefined, setTransform() {} };
            mode = 'early-throw';
            for (let i = 0; i < 2; i++) raf.shift()!(9 + i);
            const balanced = depth === 0;
            mode = 'ok';
            raf.shift()!(11);
            check('DCE-25-A4: pre-scene exceptions unwind both Canvas save entries even without native reset; next frame draws with balanced state',
                balanced && depth === 0 && outcomes[outcomes.length - 1] === 'submitted' && raf.length === 1,
                JSON.stringify({ balanced, depth, restores, outcomes }));
            // The third failed preparation retires P before the outer catch runs.
            P.prepareErr = 2;
            r['_lmPixiFail'] = () => { fails++; P.prepareErr = 0; r['_lmPixi'] = null; };
            mode = 'throw';
            raf.shift()!(12);
            const last = out.filter(x => x[0] === 'caught.render' && x[1] === 'frame').pop();
            const ev = last?.[3] as { from?: string; frameErr?: number } | undefined;
            check('DCE-25-A4: third preparation failure reports original backend/count before renderer retirement', ev?.from === 'webgl' && ev.frameErr === 3 && (last?.[6] as { error?: unknown })?.error === sceneErr && r['_lmPixi'] === null,
                JSON.stringify({ ev, retired: r['_lmPixi'] === null }));
            r['_lmPixi'] = P;
            mode = 'ok';
            const prof = sc['clientProfiler'] as Record<string, unknown>;
            let spanCalls = 0, afterCalls = 0, holdExit = 0;
            prof['netOn'] = true;
            prof['net'] = { rafIn: () => 1, rafOut(_token: number, kind: number | boolean) { if (kind === 2) holdExit++; throw sceneErr; }, rafSubmit() {}, rafFail() {}, prob() {}, span() { spanCalls++; throw sceneErr; } };
            r['_lmPaintFrameOverlays'] = () => 1;
            sc['_lmAfterFrame'] = () => { afterCalls++; };
            const oldSubmits = submits, oldFps = fps, oldFails = fails, oldIncidents = out.length;
            raf.shift()!(13);
            check('DCE-25-A4: throwing optional profiler spans cannot suppress a valid presentation or accuse the renderer',
                submits === oldSubmits + 1 && fps === oldFps + 1 && fails === oldFails && out.length === oldIncidents && afterCalls === 1 && spanCalls === 3 && outcomes[outcomes.length - 1] === 'submitted' && raf.length === 1,
                JSON.stringify({ submits, oldSubmits, fps, oldFps, fails, oldFails, afterCalls, spanCalls, addedIncidents: out.length - oldIncidents }));
            prof['recordGrid'] = () => { throw sceneErr; };
            (prof['net'] as Record<string, unknown>)['prob'] = () => { throw new Error('test counter failure'); };
            const beforeGrid = submits;
            raf.shift()!(14);
            const gridOK = submits === beforeGrid + 1 && outcomes[outcomes.length - 1] === 'submitted';
            const keepCtx = r['ctx'];
            r['ctx'] = null;
            const beforeMissing = out.length;
            raf.shift()!(15);
            const missingOK = out.length === beforeMissing && outcomes[outcomes.length - 1] === 'failed';
            r['ctx'] = keepCtx;
            mode = 'throw';
            raf.shift()!(16);
            const lastScene = out.filter(x => x[0] === 'caught.render' && x[1] === 'frame').pop();
            const causeOK = (lastScene?.[6] as { error?: unknown })?.error === sceneErr && outcomes[outcomes.length - 1] === 'failed';
            check('DCE-25-A4: throwing grid and problem counters cannot fail a valid frame, turn missing context into an exception or replace original scene error', gridOK && missingOK && causeOK, JSON.stringify({ gridOK, missingOK, causeOK }));
            sc['_lmReplayHoldUntil'] = 200;
            let holdThrew = false;
            try { raf.shift()!(17); } catch (e) { holdThrew = true; }
            check('DCE-25-A4: throwing optional profiler exit on intentional replay hold is contained with one RAF pending', holdExit === 1 && !holdThrew && !r['_lmRendering'] && raf.length === 1, JSON.stringify({ holdExit, holdThrew, rendering: r['_lmRendering'], raf: raf.length }));
        }
        // DCE-25-A4 frame preparation end
        // DCE-25-A4 skin queue: bounded admission and allocation retirement with late native completion.
        {
            class FakeCanvas { width = 256; height = 256; }
            class FakeImage { width = 256; height = 256; naturalWidth = 256; naturalHeight = 256; complete = true; }
            const rig = () => {
                let finish: ((b: { close(): void }) => void) | undefined, closed = 0;
                const c: Record<string, unknown> = {
                    drawRender: {}, legendmod: {}, HTMLImageElement: FakeImage, HTMLCanvasElement: FakeCanvas,
                    createImageBitmap: () => ({ then(ok: (b: { close(): void }) => void) { finish = ok; } }),
                    requestAnimationFrame: () => 1,
                    _lmMergeDescriptors: (o: object, p: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(p))
                };
                c['window'] = c;
                vm.createContext(c);
                for (const f of ['render-pixi-skin-gpu', 'render-pixi-skin-upload']) vm.runInContext(fs.readFileSync('LMexpress/engine/core/render/' + f + '.js', 'utf8'), c);
                const r = c['drawRender'] as Record<string, unknown> & {
                    _lmQueueSkinUpload(n: object, key: string, own: boolean): boolean;
                    _lmSkinQueueRoom?(own: boolean, video: boolean): boolean;
                    _lmGlSkinRelease(): void;
                    _lmSkinReady: unknown[]; _lmSkinPend: { keys: Record<string, unknown> };
                    _lmSkinBmpN: number; _lmSkinQBytes: number;
                };
                Object.assign(r, { glSkinTexSize: 256, glSkinArray: {}, _lmGlGen: 1, _lmGlAge: 1, _lmSkinGl: () => ({}), _lmScheduleSkinUploads() {} });
                return { r, settle: () => finish!({ close() { closed++; } }), closed: () => closed };
            };
            const cap = rig().r;
            for (let i = 0; i < 1000; i++) cap._lmQueueSkinUpload(new FakeCanvas(), 'test-' + i, false);
            const ordinary = cap._lmSkinReady.length;
            const videoRoom = cap._lmSkinQueueRoom?.(false, true) === true;
            for (let i = 0; i < 100; i++) cap._lmQueueSkinUpload(new FakeCanvas(), 'own-' + i, true);
            const bounded = ordinary === 224 && videoRoom && cap._lmSkinReady.length === 256 &&
                Object.keys(cap._lmSkinPend.keys).length === 256 && cap._lmSkinQueueRoom?.(false, true) === false;
            check('DCE-25-A4: zero-bitmap CPU skin jobs also have a bounded ready queue, with reserved capacity for video and own demand', bounded,
                JSON.stringify({ ordinary, total: cap._lmSkinReady.length, videoRoom }));
            const late = rig(), d = late.r;
            d._lmQueueSkinUpload(new FakeCanvas(), 'ready', false);
            d._lmQueueSkinUpload(new FakeImage(), 'decode', false);
            const before = d._lmSkinBmpN === 1 && d._lmSkinQBytes === 256 * 256 * 4;
            d._lmGlSkinRelease();
            const released = d._lmSkinReady.length === 0 && Object.keys(d._lmSkinPend.keys).length === 0 &&
                d._lmSkinBmpN === 1 && d._lmSkinQBytes === 256 * 256 * 4;
            late.settle();
            const retired = d._lmSkinReady.length === 0 && d._lmSkinBmpN === 0 && d._lmSkinQBytes === 0 && late.closed() === 1;
            check('DCE-25-A4: retiring a skin allocation drops ready and pending identities immediately, keeps native reservations, closes obsolete late decode exactly once',
                before && released && retired, JSON.stringify({ before, released, retired, ready: d._lmSkinReady.length, native: d._lmSkinBmpN, bytes: d._lmSkinQBytes, closed: late.closed() }));
        }
        // DCE-25-A4: failed static upload must not poison a replacement allocation.
        {
            const c: Record<string, unknown> = {
                drawRender: {}, legendmod: {}, _lmMergeDescriptors: (o: object, p: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(p))
            };
            c['window'] = c;
            vm.createContext(c);
            for (const f of ['render-pixi-skin-gpu', 'render-pixi-skin-upload', 'render-pixi-cell-pack']) vm.runInContext(fs.readFileSync('LMexpress/engine/core/render/' + f + '.js', 'utf8'), c);
            const d = c['drawRender'] as Record<string, unknown> & {
                glSkinMap: Record<string, number>; glSkinNodeMap: WeakMap<object, number>; glSkinArray: object;
                _lmGlGen: number; _lmUploadSkinJob(j: object, bmp: null): void;
                uploadSkinTexture(key: string, n: object, own: boolean): number;
                _lmSkinLayerOf(k: string, n: object, own: boolean): number;
            };
            let mode = 'replace', writes = 0;
            const gl = {}, old = { width: 256, height: 256 }, fresh = { width: 256, height: 256 };
            const reset = () => {
                d.glSkinArray = {}; d.glSkinMap = { key: 7 }; d.glSkinNodeMap = new WeakMap([[fresh, 7]]);
                d._lmGlGen++;
            };
            Object.assign(d, {
                glSkinTexSize: 256, glSkinMaxLayers: 128, _lmGlGen: 1, glSkinArray: {}, glSkinMap: {}, glSkinNodeMap: new WeakMap(),
                _lmSkinGl: () => gl, _lmRawGlLost: () => false, _lmRawGlArrayUnbind() {},
                _lmSkinSized: (n: object) => n, _lmSkinLayerFree: () => 3, _lmSkinLayerStore() {},
                _lmSkinArrayOf: () => d.glSkinArray, _lmSkinMips() {}, _lmSkinVerify: () => true,
                _lmQueueSkinUpload: () => false, _lmSkinGpuPut: () => false, _lmSkinLayerKey() {},
                _lmRawGlLayerPut() { writes++; if (mode === 'replace') reset(); if (mode !== 'ok') throw new Error('test upload failure'); }
            });
            d._lmUploadSkinJob({ node: old, keys: ['key'], gen: 1, sync: true }, null);
            const asyncStale = d.glSkinMap['key'] === 7 && d.glSkinNodeMap.get(fresh) === 7 && !d.glSkinNodeMap.has(old);
            d.glSkinMap = {}; d.glSkinNodeMap = new WeakMap();
            d.uploadSkinTexture('key', old, false);
            const syncStale = d.glSkinMap['key'] === 7 && d.glSkinNodeMap.get(fresh) === 7 && !d.glSkinNodeMap.has(old);
            mode = 'bad';
            d.glSkinMap = {}; d.glSkinNodeMap = new WeakMap([[fresh, 7]]);
            d.uploadSkinTexture('key', old, false);
            const first = writes;
            const neg = d.glSkinMap['key'] === -1 && d.glSkinNodeMap.get(old) === -1;
            d._lmSkinLayerOf('key', old, false);
            const noRepeat = writes === first;
            mode = 'ok';
            const healthy = d._lmSkinLayerOf('key', fresh, false) === 7;
            check('DCE-25-A4: stale failed sync/queued skin uploads cannot poison replacement allocation; same-node failure is cached and healthy replacement remains usable',
                asyncStale && syncStale && neg && noRepeat && healthy, JSON.stringify({ asyncStale, syncStale, neg, noRepeat, healthy, writes }));
        }
        // DCE-25-A4 skin failure end
        // DCE-25-A4 skin queue end
        // DCE-25-A4 end
        /* #270 GFX-03: anti-aliasing is read when the context is made (the real _lmPixiCreate): a change while the
         * WebGPU adapter is still asked for, or before the WebGL2 context, is the one used and recorded (P.aa) */
        {
            const mapS: Record<string, unknown> = { glAntialias: true };
            const cc: Record<string, unknown> = { defaultmapsettings: mapS, window: { innerWidth: 10, innerHeight: 10 } };
            vm.createContext(cc);
            type Cr = { _lmPixiCreate(P: Record<string, unknown>, X: Record<string, unknown>, stale: () => boolean): Promise<unknown> | null };
            const crSrc = '({ _lmPixiInitBegin() {}, _lmPixiBackendOf(P) { return P.kind; }, ' + testHelpers.needBlock(piSrc, '_lmPixiCreate(P, X, stale) {', 'render-pixi-init.js') + '})';
            const cr = vm.runInContext(crSrc, cc) as Cr;
            /* the adapter answers later (a thenable held until adapter() is called) */
            let adapter: (ok: boolean) => void = () => { };
            const inits: unknown[] = [];
            class Gpu { init(o: { antialias: unknown }) { inits.push(o.antialias); return Promise.resolve(); } }
            const Pg: Record<string, unknown> = { kind: 'webgpu', canvas: {} };
            cr._lmPixiCreate(Pg, { WebGPURenderer: Gpu, isWebGPUSupported: () => ({ then(f: (ok: boolean) => unknown) { adapter = (ok) => { f(ok); }; return Promise.resolve(); } }) }, () => false);
            mapS['glAntialias'] = false;
            adapter(true);
            const ctxAttrs: unknown[] = [];
            class Wgl { init() { return Promise.resolve(); } }
            const Pw: Record<string, unknown> = { kind: 'webgl', canvas: { getContext(_k: string, a: { antialias: unknown }) { ctxAttrs.push(a.antialias); return {}; } } };
            mapS['glAntialias'] = true;
            cr._lmPixiCreate(Pw, { WebGLRenderer: Wgl }, () => false);
            check('#270 GFX-03: anti-aliasing changed while the WebGPU adapter loads is the one the context gets and P.aa records; WebGL2 reads it when its context is made',
                JSON.stringify(inits) === '[false]' && Pg['aa'] === false && JSON.stringify(ctxAttrs) === '[true]' && Pw['aa'] === true, JSON.stringify({ inits, Pg: Pg['aa'], ctxAttrs, Pw: Pw['aa'] }));
        }
        /* #270 SESSION-01: the real lmWorldDom('token') (runtime-globals.js) the map size reads is the current server's token,
         * never a draft typed in the Join box and not joined (a typed replay^ key changed the map geometry) */
        {
            const rgJs = fs.readFileSync('LMexpress/engine/core/boot/runtime-globals.js', 'utf8').replace(/\r\n/g, '\n');
            const box: Record<string, unknown> = { _lmTyped: true, _lmWrote: 'live.example:443', _lmHeld: null, value: 'replay^abcdefg' };
            const rc: Record<string, unknown> = { document: { getElementById: (id: string) => (id === 'server-token' ? box : null), activeElement: null }, window: {} };
            rc['$'] = (sel: string) => ({ val: () => (sel === '#server-token' ? box['value'] : '') });
            vm.createContext(rc);
            vm.runInContext(testHelpers.needBlock(rgJs, 'function lmWorldDom(op, noSp) {', 'runtime-globals.js') + '\n' +
                testHelpers.needBlock(rgJs, 'function _lmTokenBoxValue(id) {', 'runtime-globals.js'), rc);
            const typed = vm.runInContext('lmWorldDom("token")', rc);
            box['_lmTyped'] = false; box['value'] = 'replay^hijklmn';
            const joined = vm.runInContext('lmWorldDom("token")', rc);
            check('#270 SESSION-01: lmWorldDom("token") gives the current server while a typed draft waits in the Join box; the joined value after',
                typed === 'live.example:443' && joined === 'replay^hijklmn', JSON.stringify({ typed, joined }));
        }
        /* #270 SESSION-02: the real getRegionCode (master-client.js): a country lookup that fails after the player joined a server
         * or picked a region meanwhile (a newer connection generation) does nothing (no checkRegion, no region write) */
        {
            const mcJs = fs.readFileSync('LMexpress/engine/master/master-client.js', 'utf8').replace(/\r\n/g, '\n');
            let opts: { error(): void } | null = null;
            const done: string[] = [];
            const mc: Record<string, unknown> = { localStorage: { getItem: () => null, removeItem() { } }, master: { master_url_http: 'https://m.test' } };
            mc['window'] = mc;
            mc['$'] = Object.assign((_s: string) => ({ val: () => 'EU' }), { ajax: (_u: string, o: { error(): void }) => { opts = o; return {}; } });
            vm.createContext(mc);
            const o = vm.runInContext('({' + testHelpers.needBlock(mcJs, '        getRegionCode() {', 'master-client.js').trim() + '})', mc) as { getRegionCode(this: unknown): void };
            const self = { connectionGeneration: 1, checkRegion() { done.push('checkRegion'); }, setRegion() { done.push('setRegion'); }, checkPartyHash: () => true, reconnect() { done.push('reconnect'); } };
            o.getRegionCode.call(self);
            self.connectionGeneration = 2;
            if (opts) (opts as { error(): void }).error.call({});
            const stale = done.join();
            self.connectionGeneration = 1; done.length = 0;
            o.getRegionCode.call(self);
            if (opts) (opts as { error(): void }).error.call({});
            check('#270 SESSION-02: a stale failed country lookup changes no region UI or storage; a current one checks and sets the region',
                stale === '' && done.join() === 'checkRegion,setRegion', JSON.stringify({ stale, current: done.join() }));
        }
    }
}

/* #186 R08 / R09 / R10 / R11 follow-up regression coverage */
if (groups.on()) {
    /* R08: repeated roster/API/mobile mbSelectPlayer(1) clicks reuse in-flight P1 Play without duplicate play() calls */
    const e08 = env({ focus: 1, mainAlive: true, units: 1, slots: true });
    const p08 = p1Lobby(e08.ctx);
    const sel1a = e08.ctx.application.mbSelectPlayer(1);
    const sel1b = e08.ctx.application.mbSelectPlayer(1);
    const sel1c = e08.ctx.application.mbSelectPlayer(1);
    const keptP2 = e08.ctx.multiboxPlayerEnabled === 1 && e08.ctx.lmMbPlayers.p1Pending() === true;
    const dedupPlays08 = e08.ctx.application.mbSelectPlayer(1) ? p08.n : -1;
    e08.ctx.legendmod._lmLastSpawnDispatch = { kind: 'refused', reason: 'not-ready' };
    const refusedClearedPend = e08.ctx.lmMbPlayers.p1Pending() === false;
    const sel1Retry = e08.ctx.application.mbSelectPlayer(1);
    e08.ctx.legendmod._lmLastSpawnDispatch = { kind: 'sent' };
    e08.ctx.legendmod.play = true; e08.ctx.legendmod._lmLife = 2; e08.ctx.legendmod.playerCells = [{}];
    const settled08 = e08.ctx.lmMbPlayers.settleP1Focus();
    check('#186 R08 + R10: repeated mbSelectPlayer(1) deduplicates in-flight P1 spawn, refused clears pending focus, retry after refusal settles on next life + own cell',
        sel1a === true && sel1b === true && sel1c === true && keptP2 && dedupPlays08 === 1 &&
        refusedClearedPend && sel1Retry === true && Number(p08.n) === 2 && settled08 === true && !e08.ctx.multiboxPlayerEnabled,
        JSON.stringify({ plays: p08.n, dedupPlays08, keptP2, refusedClearedPend, settled08, focus: e08.ctx.multiboxPlayerEnabled }));

    /* R10: roster chip highlights P1 as lm-mb-pend while dead P1 awaits spawn, and obsolete P1 focus never fires on a later life */
    const rosterSrc = fs.readFileSync('LMexpress/engine/core/app/app-multibox-roster.js', 'utf8');
    const rosterHtmlFn = sourceAst.symbols(rosterSrc, 'app-multibox-roster.js').members('_lmMbRosterHtml');
    const rCtx: Record<string, unknown> = {
        window: null, multiboxPlayerEnabled: 1,
        legendmod: { slotId: 1, playerMass: 0 },
        lmMbUnits: () => [{ slotId: 2, slotEpoch: 1, number: 1, player: true, active: true, playerMass: 250 }],
        _lmMbList: [],
        lmMultiboxControlledPlayer: () => 2,
        lmMbPendingUnit: () => null,
        lmMbPlayers: { p1Pending: () => true, count: () => 1 },
        lmMbCapacity: () => 5,
        lmMbSlotOf: (p: { slotId?: number }) => p && p.slotId ? p.slotId : 1,
        lmMbStatus: (_p: unknown) => 'dead',
        lmMbSlotColor: () => '#00d9cc',
        lmT: (k: string) => k,
        _lmG1e: (s: string) => s,
        _lmMbSignalBars: () => 3,
        _lmMbSignalHtml: () => ''
    };
    rCtx['window'] = rCtx;
    vm.createContext(rCtx);
    vm.runInContext('var _lmRosterTest = { _lmMbRosterBind() {}, _lmMbEcoHtml() { return ""; }, ' + rosterHtmlFn + ' };', rCtx);
    const rHtml = (rCtx['_lmRosterTest'] as { _lmMbRosterHtml(): string })._lmMbRosterHtml();
    const obs = env({ focus: 1, mainAlive: true, units: 1, slots: true });
    p1Lobby(obs.ctx);
    obs.ctx.application.mbSelectPlayer(1);
    obs.ctx.legendmod.play = true; obs.ctx.legendmod._lmLife = 3; obs.ctx.legendmod.playerCells = [{}];
    const obsoleteBlocked = obs.ctx.lmMbPlayers.settleP1Focus();
    check('#186 R10: roster marks P1 chip lm-mb-pend while pending and obsolete focus from life 1 never switches focus on life 3',
        rHtml.includes('data-lm-mb-slot="1"') && /lm-mb-dead lm-mb-pend" data-lm-mb-slot="1"/.test(rHtml) && !obsoleteBlocked && obs.ctx.multiboxPlayerEnabled === 1,
        JSON.stringify({ rHtml, obsoleteBlocked, focus: obs.ctx.multiboxPlayerEnabled }));

    /* Owner 2026-12-11: the team board moves below the roster only while the roster shows and covers it */
    const teamFitFn = sourceAst.symbols(rosterSrc, 'app-multibox-roster.js').members('_lmMbTeamFit');
    const t5Props: Record<string, string> = {};
    const t5 = {
        style: { setProperty(k: string, v: string) { t5Props[k] = v; }, removeProperty(k: string) { delete t5Props[k]; } },
        getClientRects: () => [1],
        getBoundingClientRect() { const m = parseFloat(t5Props['margin-top'] || '0'), ml = parseFloat(t5Props['margin-left'] || '0'); return { left: 10 + ml, right: 230 + ml, top: 55 + m, bottom: 155 + m, width: 220, height: 100 }; }
    };
    const tfCtx: Record<string, unknown> = { window: null, document: { getElementById: (id: string) => id === 'top5-hud' ? t5 : null } };
    tfCtx['window'] = tfCtx;
    vm.createContext(tfCtx);
    vm.runInContext('var _lmTeamFitTest = { ' + teamFitFn + ' };', tfCtx);
    const tf = tfCtx['_lmTeamFitTest'] as { _lmMbTeamFit(el: unknown): void, _lmMbTeamDy?: number };
    const rosterEl = { getBoundingClientRect: () => ({ left: 10, right: 280, top: 40, bottom: 70, width: 270, height: 30 }) };
    tf._lmMbTeamFit(rosterEl);
    const fitShift = t5Props['margin-top'];
    tf._lmMbTeamFit(rosterEl);
    const fitStable = t5Props['margin-top'];
    tf._lmMbTeamFit(null);
    const fitCleared = !('margin-top' in t5Props);
    (tfCtx as { LMHudEditor?: unknown }).LMHudEditor = { owns: (id: string) => id === 'team', isEditing: () => false };
    tf._lmMbTeamFit(rosterEl);
    const fitPlaced = !('margin-top' in t5Props);
    check('team board: moved below the multibox roster only while it shows and covers it, back without it, never when a HUD layout places it',
        fitShift === '19px' && fitStable === '19px' && fitCleared && fitPlaced,
        JSON.stringify({ fitShift, fitStable, fitCleared, fitPlaced }));
    /* #276 A4-HUD-14: a roster as high as a 640x360 screen (a layout's, scale 2): the board goes beside it (margin-left), not
     * 334 px down off the screen; a roster as wide too leaves the board as low as it stays on the screen */
    delete (tfCtx as { LMHudEditor?: unknown }).LMHudEditor;
    Object.assign(tfCtx, { innerWidth: 640, innerHeight: 360 });
    tf._lmMbTeamFit({ getBoundingClientRect: () => ({ left: 4, right: 344, top: 40, bottom: 360, width: 340, height: 320 }) });
    const beside = [t5Props['margin-top'] || '-', t5Props['margin-left'] || '-'].join(' ');
    tf._lmMbTeamFit({ getBoundingClientRect: () => ({ left: 4, right: 600, top: 40, bottom: 360, width: 596, height: 320 }) });
    const capped = [t5Props['margin-top'] || '-', t5Props['margin-left'] || '-'].join(' ');
    tf._lmMbTeamFit(null);
    const restored = [t5Props['margin-top'] || '-', t5Props['margin-left'] || '-'].join(' ');
    check('#276 A4-HUD-14: team board beside a screen-high roster (margin-left 338px), as low as the screen lets it when there is no side room (205px), back without the roster (' + [beside, capped, restored].join(' | ') + ')',
        beside === '- 338px' && capped === '205px -' && restored === '- -', [beside, capped, restored].join(' | '));

    /* Owner 2026-12-11: the session line is on the Game Over card, no longer under the menu footer */
    const sessFn = sourceAst.symbols(fs.readFileSync('LMexpress/engine/core/stats/history-badges.js', 'utf8'), 'history-badges.js').symbol('_lmSessionStats');
    const sessStore: Record<string, string> = {};
    let sessOldRemoved = 0;
    const sessOld = { parentNode: { removeChild() { sessOldRemoved++; sessOld.parentNode = null as unknown as typeof sessOld.parentNode; } } };
    const sessCtx: Record<string, unknown> = {
        sessionStorage: { getItem: (k: string) => sessStore[k] ?? null, setItem: (k: string, v: string) => { sessStore[k] = v; } },
        document: { getElementById: (id: string) => id === 'lm-session-stats' && sessOld.parentNode ? sessOld : null, createElement() { throw new Error('no menu element is made'); } },
        lmT: (k: string, n?: number) => k === 'sessionLine' ? 'S {0} {1} {2}' : k === 'game1.unit.m' ? n + 'm' : k === 'game1.unit.h' ? n + 'h' : k
    };
    /* the page's window (#269: its session part, window.lmStore.session, when the store is there; here the storage) */
    sessCtx['window'] = sessCtx;
    vm.createContext(sessCtx);
    vm.runInContext(sessFn + '; var _sessF = _lmSessionStats;', sessCtx);
    const sessF = sessCtx['_sessF'] as (u?: { best: number, ms: number }) => string;
    const sessNone = sessF();
    const sessOne = sessF({ best: 108, ms: 5 * 60000 });
    const sessTwo = sessF({ best: 90, ms: 60000 });
    check('session line: returned for the Game Over card (games, best mass, time played), empty before a game, no menu element made, an old one removed',
        sessNone === '' && sessOne === 'S 1 108 5m' && sessTwo === 'S 2 108 6m' && sessOldRemoved === 1,
        JSON.stringify({ sessNone, sessOne, sessTwo, sessOldRemoved }));

    /* R09: duplicate all-dead Game Over packet preserves existing live modal for same life without rebuilding */
    const mrSrc09 = fs.readFileSync('LMexpress/engine/core/ui/match-results.js', 'utf8');
    let mrCreated09 = 0, mrRetired09 = 0;
    const mrEl09: Record<string, unknown> = {
        id: 'lm-gameover-modal', innerHTML: '', style: {}, dataset: {},
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener() { },
        remove() { mrRetired09++; this['parentNode'] = null; }
    };
    const mrLm09: Record<string, unknown> = { _connectSeq: 4, socket: {}, _lmLife: 2, play: false };
    const mrEmitted09: unknown[] = [];
    const mrCtx09: Record<string, unknown> = {
        window: null, legendmod: mrLm09, ogario: mrLm09,
        defaultmapsettings: { gameOverStats: true, autoResp: false, massFormat: 0 },
        lmDeathScope: () => 'all',
        LMEvents: { _has: () => true, emit: (_ev: string, d: unknown) => mrEmitted09.push(d) },
        _lmHooks: { on() { } },
        _lmTH: (k: string) => k, lmT: (k: string) => k,
        lmThemeEffective: () => ({}),
        lmKillerShown: () => null, _lmPersonalBests: () => ({ best: null }),
        lmMbLiving: () => 0, lmMbAlive: () => false, _isExpandingLandClient: () => false,
        lmTimeAlive() { }, lmMbPlayers: { setMainHeld() { } }, LegendModSpawn() { }, lmMbPlayerEvent() { },
        navigator: {}, profiles: [], application: { selectedProfile: 0 },
        $: () => ({ stop: () => ({ show() { } }) }),
        _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)),
        document: {
            head: { appendChild() { } },
            createElement: () => { mrCreated09++; return { firstChild: mrEl09, style: {}, textContent: '', id: '' }; },
            getElementById: (id: string) => id === 'lm-gameover-modal' && mrEl09['parentNode'] ? mrEl09 : (id === 'lm-go-keyframes' ? {} : null),
            body: { appendChild(el: { parentNode?: unknown }) { el.parentNode = mrCtx09; } }
        },
        setTimeout: () => 1, clearTimeout() { }
    };
    mrCtx09['window'] = mrCtx09;
    vm.createContext(mrCtx09);
    vm.runInContext(mrSrc09, mrCtx09);
    (mrLm09 as { showSessionStats(u: unknown): void }).showSessionStats({ highestMass: 300, finalMass: 250, timeTotal: 15 });
    (mrLm09 as { showSessionStats(u: unknown): void }).showSessionStats({ highestMass: 300, finalMass: 250, timeTotal: 15 });
    check('#186 R09: duplicate all-dead Game Over packet preserves existing current modal without recreating or double-emitting',
        mrCreated09 === 1 && mrRetired09 === 0 && mrEmitted09.length === 1,
        JSON.stringify({ mrCreated09, mrRetired09, emitted: mrEmitted09.length }));

    /* owner 2026-12-15: no Game Over card for a death auto-respawn respawns (application._lmAutoRespawnDue) nor during a
     * Quick Respawn (application._lmQuickReq), the gameStats event still goes out; the card's ✕ always closes it, also
     * once its life is over (a respawn whose spawn did not reach the card), and a fade ends with the card gone even when
     * a new life came meanwhile (the faded card stayed over the page) */
    const goRun = (app: Record<string, unknown>, mode = '', finalPosition?: number, serverType = 'agario', packetStats?: unknown, reason?: number, captureShare = false, brState?: Record<string, unknown>, holdBr = false) => {
        let markup = '';
        const shareText: string[] = [];
        const shareBtn = { isConnected: true, style: {}, addEventListener() {} };
        const shareCtx = { createLinearGradient: () => ({ addColorStop() {} }), fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {}, quadraticCurveTo() {}, closePath() {}, fillText(value: string) { shareText.push(value); } };
        const shareCanvas = { width: 0, height: 0, getContext: () => shareCtx, toBlob: (cb: (b: null) => void) => cb(null) };
        const timers: Array<() => void> = [];
        const delays: Array<number | undefined> = [];
        const clicks: Array<(e: unknown) => void> = [];
        const themeHooks = new Set<unknown>();
        const graphCanvas = { isConnected: true, width: 276, height: 60, getContext() { throw new Error('no canvas'); } };
        const el: Record<string, unknown> = {
            id: 'lm-gameover-modal', innerHTML: '', style: {}, dataset: {},
            querySelector: (s: string) => s === '#lm-go-graph' ? graphCanvas : null, querySelectorAll: () => [], addEventListener() { }
        };
        const closeBtn = { style: {}, addEventListener: (_t: string, f: (e: unknown) => void) => { clicks.push(f); } };
        let made = 0;
        const conn: Record<string, unknown> = { _connectSeq: 4, socket: {}, _lmLife: 2, play: false, gameMode: mode, serverType, ...(brState ?? {}) };
        const emitted: unknown[] = [];
        const body = { appendChild(x: Record<string, unknown>) { x['parentNode'] = { removeChild(y: Record<string, unknown>) { y['parentNode'] = null; } }; } };
        const ctx: Record<string, unknown> = {
            window: null, legendmod: conn, ogario: conn,
            defaultmapsettings: { gameOverStats: true, autoResp: !!app['_auto'], massFormat: 0 },
            lmDeathScope: () => 'all',
            LMEvents: { _has: () => true, emit: (_ev: string, d: unknown) => emitted.push(d) },
            _lmHooks: { on(n: string, f: unknown) { if (n === 'themeChange') themeHooks.add(f); }, off(n: string, f: unknown) { if (n === 'themeChange') themeHooks.delete(f); } }, _lmTH: (k: string) => k, lmT: (k: string) => k, lmThemeEffective: () => ({}),
            lmKillerShown: () => null, _lmPersonalBests: () => ({ best: null }),
            lmMbLiving: () => 0, lmMbAlive: () => false, _isExpandingLandClient: () => false,
            navigator: captureShare ? { share() {} } : {}, profiles: [], application: app,
            $: () => ({ stop: () => ({ show() { } }) }),
            _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)),
            document: {
                head: { appendChild() { } },
                createElement: (tag: string) => { if (captureShare && tag === 'canvas') return shareCanvas; made++; return { firstChild: el, style: {}, textContent: '', id: '', set innerHTML(v: string) { markup = v; } }; },
                getElementById: (id: string) => captureShare && id === 'lm-go-share' ? shareBtn : id === 'lm-gameover-modal' && el['parentNode'] ? el : id === 'lm-go-close' && el['parentNode'] ? closeBtn : (id === 'lm-go-keyframes' ? {} : null),
                body
            },
            setTimeout: (f: () => void, ms?: number) => { timers.push(f); delays.push(ms); return timers.length; }, clearTimeout() { }
        };
        ctx['window'] = ctx;
        vm.createContext(ctx);
        vm.runInContext(mrSrc09, ctx);
        (conn as { showSessionStats(u: unknown, brReason?: number): void }).showSessionStats(packetStats ?? { highestMass: 300, finalMass: 250, timeTotal: 15, finalPosition }, reason);
        /* #322: the official Battle Royale card waits 3 s; run that one timer only unless the case holds it back */
        const brDelayed = delays[0] === 3000 && !holdBr;
        if (brDelayed) { delays.length = 0; timers.shift()!(); }
        const fire = (): void => { const fs2 = timers.splice(0); fs2.forEach((f) => f()); };
        const close = (): void => clicks.forEach((f) => f({ stopPropagation() { } }));
        if (captureShare) fire();
        return { conn, el, made, emitted, fire, close, held: () => holdBr && delays[0] === 3000 ? timers.shift()! : null, getMarkup: () => markup, markup, shareText, shown: () => !!el['parentNode'], hooks: () => themeHooks.size };
    };
    const br = goRun({ selectedProfile: 0 }, ':battleroyale', 3);
    const brUnknown = goRun({ selectedProfile: 0 }, ':battleroyale', -1);
    const ffa = goRun({ selectedProfile: 0 }, ':ffa', 3);
    const other = goRun({ selectedProfile: 0 }, ':battleroyale', 3, 'expandingland');
    check('#311: official Battle Royale card uses dedicated title and prominent verified placement; unknown stays unknown, other modes/servers retain Game Over',
        br.markup.includes('data-i18n="lmx.ui.brResult"') && br.markup.includes('>#3</span>') &&
        br.markup.indexOf('data-i18n="finalPosition"') < br.markup.indexOf('data-i18n="finalMass"') &&
        brUnknown.markup.includes('data-i18n="lmx.ui.brResult"') && !brUnknown.markup.includes('>#-1</span>') &&
        ffa.markup.includes('data-i18n="gameOver"') && other.markup.includes('data-i18n="gameOver"'));
    /* #322: standings, winner/placed heading, alive counter and Spectate inside the same card */
    const brRanks = [{ place: 1, name: 'Ann<b>' }, { place: 2, name: 'Bob' }, { place: 3, name: '' }, { place: 4, name: 'Dee' }];
    const brState = (own: number, players: number, at = Date.now()) => ({
        battleRoyale: { players, rank: brRanks, playerRank: own }, _lmBrRankAt: at, _lmSpecSetMode() { }
    });
    const brWin = goRun({ selectedProfile: 0 }, ':battleroyale', 1, 'agario', undefined, undefined, false, brState(1, 3));
    const brLose = goRun({ selectedProfile: 0 }, ':battleroyale', 3, 'agario', undefined, undefined, false, brState(3, 5));
    const brStale = goRun({ selectedProfile: 0 }, ':battleroyale', 3, 'agario', undefined, undefined, false, brState(3, 5, Date.now() - 600000));
    const brAlone = goRun({ selectedProfile: 0 }, ':battleroyale', 3, 'agario', undefined, undefined, false, brState(3, 1));
    check('#322: BR card names the winner and shows the top rows with the own row highlighted, Players Alive and Spectate',
        brWin.markup.includes('data-i18n="lmx.ui.brWon"') && !brWin.markup.includes('lm-go-br-spec') &&
        brLose.markup.includes('data-i18n="lmx.ui.brResult"') && brLose.markup.includes('lmx.ui.brPlaced') && brLose.markup.includes('#3') &&
        brLose.markup.includes('Ann&lt;b&gt;') && !brLose.markup.includes('Ann<b>') && brLose.markup.includes('3. game2.unnamedCell') &&
        brLose.markup.includes('background:rgba(255,255,255,0.1)') &&
        !brLose.markup.includes('4. Dee') && brLose.markup.includes('lmx.ui.brPlayersAlive') && brLose.markup.includes('id="lm-go-br-spec"'),
        brLose.markup.slice(brLose.markup.indexOf('id="lm-go-br"'), brLose.markup.indexOf('id="lm-go-br"') + 900));
    /* #322: the BR card opens 3 s after the death, not before; a respawn or leaving cancels it; other modes open at once */
    const brHold = goRun({ selectedProfile: 0 }, ':battleroyale', 3, 'agario', undefined, undefined, false, brState(3, 5), true);
    const brHoldMarkup0 = brHold.getMarkup(), brHoldShown0 = brHold.shown(), brHoldEmitted = brHold.emitted.length;
    const brHoldFire = brHold.held();
    if (brHoldFire) brHoldFire();
    const brRespawn = goRun({ selectedProfile: 0 }, ':battleroyale', 3, 'agario', undefined, undefined, false, brState(3, 5), true);
    (brRespawn.conn as { _lmLife: number })._lmLife++;
    const brRespawnFire = brRespawn.held();
    if (brRespawnFire) brRespawnFire();
    const brLeft = goRun({ selectedProfile: 0 }, ':battleroyale', 3, 'agario', undefined, undefined, false, brState(3, 5), true);
    (brLeft.conn as { socket: unknown }).socket = {};
    const brLeftFire = brLeft.held();
    if (brLeftFire) brLeftFire();
    check('#322: the Battle Royale card opens 3 s after the death (stats event at once); a respawn or leaving cancels it; other modes open at once',
        brHoldMarkup0 === '' && !brHoldShown0 && brHoldEmitted === 1 && !!brHoldFire && brHold.getMarkup().includes('lmx.ui.brResult') && brHold.shown() &&
        !!brRespawnFire && brRespawn.getMarkup() === '' && !brRespawn.shown() &&
        !!brLeftFire && brLeft.getMarkup() === '' && !brLeft.shown() &&
        ffa.markup.includes('data-i18n="gameOver"'));
    check('#322: no Spectate when one player is left, stale results are not shown, other modes have no BR block',
        !brAlone.markup.includes('lm-go-br-spec') && !brStale.markup.includes('Ann&lt;b&gt;') && !brStale.markup.includes('lm-go-br-list') &&
        !goRun({ selectedProfile: 0 }, ':ffa', 3, 'agario', undefined, undefined, false, brState(3, 5)).markup.includes('id="lm-go-br"'));
    /* #322: the potion line of a game over card (won a potion, or every slot is full), main connection only */
    const potWon = goRun({ selectedProfile: 0 }, ':ffa', 3, 'agario', undefined, undefined, false, { _lmGoPotion: 'won' });
    const potFull = goRun({ selectedProfile: 0 }, ':battleroyale', 3, 'agario', undefined, undefined, false, { ...brState(3, 5), _lmGoPotion: 'full' });
    const potNone = goRun({ selectedProfile: 0 }, ':ffa', 3, 'agario', undefined, undefined, false, { _lmGoPotion: '' });
    check('#322: game over card shows the won potion or the full-slots line, nothing without a potion result',
        potWon.markup.includes('id="lm-go-potion"') && potWon.markup.includes('data-i18n="game2.newPotion"') &&
        potFull.markup.includes('data-i18n="lmx.ui.potionFull"') && !potNone.markup.includes('lm-go-potion') &&
        !goRun({ selectedProfile: 0 }, ':ffa', 3).markup.includes('lm-go-potion'));
    /* #311: the actual protobuf runtime distinguishes omitted defaults from wire zeroes. */
    const brProto: Record<string, unknown> = { console };
    brProto['window'] = brProto;
    vm.createContext(brProto);
    vm.runInContext(fs.readFileSync('LMexpress/vendor/protobuf.min.js', 'utf8'), brProto);
    vm.runInContext(fs.readFileSync('LMexpress/proto.decoder.js', 'utf8'), brProto);
    const brType = (brProto['_lmProtoRoot'] as { lookupType(name: string): {
        create(v: Record<string, number>): unknown;
        encode(v: unknown): { finish(): Uint8Array };
        decode(v: Uint8Array): unknown;
    } }).lookupType('gameSessionStats');
    const brDecode = (v: Record<string, number>) => brType.decode(brType.encode(brType.create(v)).finish());
    const brRow = (html: string, key: string) => {
        const at = html.indexOf('data-i18n="' + key + '"');
        return at < 0 ? '' : html.slice(at, html.indexOf('</div>', at));
    };
    const brMissing = goRun({ selectedProfile: 0 }, ':battleroyale', undefined, 'agario', brDecode({ finalPosition: 3 }));
    const brZero = goRun({ selectedProfile: 0 }, ':battleroyale', undefined, 'agario', brDecode({ foodEaten: 0, finalMass: 0, timeTotal: 0, longestTimeAlive: 9 }));
    const brInvalid = goRun({ selectedProfile: 0 }, ':battleroyale', undefined, 'agario', { finalPosition: true, topPosition: '4', foodEaten: -1 });
    check('#311 BR observations: omitted proto3 stats unknown; explicit zero retained; no coerced placement or negative count',
        brRow(brMissing.markup, 'foodEaten').includes('>\u2014</span>') &&
        brRow(brMissing.markup, 'finalMass').includes('>\u2014</span>') &&
        brRow(brMissing.markup, 'timeAlive').includes('>\u2014</span>') &&
        brRow(brMissing.markup, 'finalPosition').includes('>#3</span>') &&
        brRow(brZero.markup, 'foodEaten').includes('>0</span>') &&
        brRow(brZero.markup, 'finalMass').includes('>0</span>') &&
        brRow(brZero.markup, 'timeAlive').includes('>0s</span>') &&
        ['finalPosition', 'topPosition', 'foodEaten'].every(key => brRow(brInvalid.markup, key).includes('>\u2014</span>')));
    /* #311 R03: run the existing canvas export itself, using decoded stats and captured fillText calls. */
    const brExport = (v: Record<string, number>, mode = ':battleroyale') => goRun({ selectedProfile: 0 }, mode, undefined, 'agario', brDecode(v), undefined, true);
    const exportValue = (lines: string[], label: string, extra = false) => {
        const at = lines.indexOf(label);
        return at < 0 ? undefined : lines[at + (extra ? 1 : -1)];
    };
    const exportKeys = [['highestMass', 'highestMass'], ['game2.bestRank', 'topPosition'], ['game2.survival', 'timeAlive'], ['game2.eliminations', 'playersEaten'], ['foodEaten', 'foodEaten'], ['massConsumed', 'massConsumed'], ['virusesEaten', 'virusesEaten']];
    const exportMatches = (r: ReturnType<typeof goRun>) => exportKeys.every(([label, key], i) => {
        const value = exportValue(r.shareText, label!, i >= 4);
        return value !== undefined && brRow(r.markup, key!).includes('>' + value + '</span>');
    });
    const brExportMissing = brExport({ finalPosition: 3 });
    const brExportZero = brExport({ highestMass: 0, finalMass: 250, timeTotal: 0, longestTimeAlive: 9, playersEaten: 0 });
    const brExportPositive = brExport({ highestMass: 300, topPosition: 2, timeTotal: 15, playersEaten: 12345, foodEaten: 12345, virusesEaten: 1, massConsumed: 250 });
    const ffaExport = brExport({ highestMass: 0, finalMass: 250, timeTotal: 0, longestTimeAlive: 9 }, ':ffa');
    check('#311 R03: actual PNG text uses all seven BR result values, including missing and explicit zero; non-BR unchanged',
        [brExportMissing, brExportZero, brExportPositive].every(exportMatches) &&
        exportValue(brExportMissing.shareText, 'highestMass') === '\u2014' &&
        exportValue(brExportZero.shareText, 'highestMass') === '0' && exportValue(brExportZero.shareText, 'game2.survival') === '0s' &&
        exportValue(ffaExport.shareText, 'highestMass') === '250' && exportValue(ffaExport.shareText, 'game2.survival') === '9s');
    const reasonKeys = ['Inactive', 'Left', 'Eaten', 'Ended', 'ServerOffline', 'ArenaOffline'];
    check('#311 BR reason: six archived enum labels; absent/unknown/malformed and nonofficial or other modes silent',
        reasonKeys.every((key, i) => brRow(goRun({ selectedProfile: 0 }, ':battleroyale', 3, 'agario', undefined, i + 1).markup, 'lmx.ui.brReason').includes('>lmx.ui.brReason' + key + '</span>')) &&
        [undefined, 0, 7, -1, 1.5].every(reason => !brRow(goRun({ selectedProfile: 0 }, ':battleroyale', 3, 'agario', undefined, reason).markup, 'lmx.ui.brReason')) &&
        !brRow(goRun({ selectedProfile: 0 }, ':ffa', 3, 'agario', undefined, 1).markup, 'lmx.ui.brReason') &&
        !brRow(goRun({ selectedProfile: 0 }, ':battleroyale', 3, 'expandingland', undefined, 1).markup, 'lmx.ui.brReason'));
    const goAuto = goRun({ selectedProfile: 0, _auto: true, _lmAutoRespawnDue: () => true });
    const goQuick = goRun({ selectedProfile: 0, _lmAutoRespawnDue: () => false, _lmQuickReq: { id: 1 } });
    const goLate = goRun({ selectedProfile: 0, _lmAutoRespawnDue: () => false, _lmMassHist: [10, 20, 30] });
    const lateShown = goLate.shown(), lateHooked = goLate.hooks(), lateRow = typeof goLate.conn['_lmRefreshBestRow'] === 'function';
    goLate.conn['_lmLife'] = 3;
    goLate.close();
    const lateClosed = !goLate.shown();
    /* #270 RESP-11: the graph's theme hook and the best row refresh go with the card */
    const lateCleaned = goLate.hooks() === 0 && goLate.conn['_lmRefreshBestRow'] === undefined;
    const goPersistent = goRun({ selectedProfile: 0, _lmAutoRespawnDue: () => false });
    goPersistent.fire();
    goPersistent.fire();
    check('Game Over stays open without interaction, even after all scheduled callbacks', goPersistent.shown());
    goPersistent.close();
    goPersistent.fire();
    check('Game Over still closes on X', !goPersistent.shown());
    const goFade = goRun({ selectedProfile: 0, _lmAutoRespawnDue: () => false });
    goFade.close();
    goFade.conn['_lmLife'] = 3;
    goFade.fire();
    check('owner 2026-12-15: no Game Over card with auto-respawn or during a Quick Respawn (gameStats still sent); its ✕ closes it after a new life too, and a fade ends with it gone',
        goAuto.made === 0 && !goAuto.shown() && goAuto.emitted.length === 1 && goQuick.made === 0 && goQuick.emitted.length === 1 &&
        lateShown && lateClosed && !goFade.shown() && lateHooked === 1 && lateRow && lateCleaned,
        JSON.stringify({ auto: [goAuto.made, goAuto.emitted.length], quick: [goQuick.made, goQuick.emitted.length], lateShown, lateClosed, fade: goFade.shown(), lateHooked, lateRow, lateCleaned }));

    /* R11: _lmMbStop immediately retires unit follow views and clears _lmMmView.at while preserving tiles and P1 follow */
    const wsSessSrc = fs.readFileSync('LMexpress/engine/core/world/world-session.js', 'utf8');
    const mbStopFn = sourceAst.symbols(wsSessSrc, 'world-session.js').members('_lmMbStop');
    const retiredPrefixes: string[] = [];
    const tileObj = { player: false, closeConnection() { } };
    const unitObj = { player: true, number: 1, slotId: 2, slotEpoch: 9, closeConnection() { }, _lmRemoved: false };
    const spectArr: Array<typeof tileObj | typeof unitObj> = [tileObj, unitObj];
    const wsStopCtx: Record<string, unknown> = {
        window: null,
        lmSpects: {
            retain(pred: (s: typeof unitObj) => boolean) {
                for (let ri = spectArr.length - 1; ri >= 0; ri--) {
                    if (!pred(spectArr[ri] as typeof unitObj)) spectArr.splice(ri, 1);
                }
            }
        },
        lmMbAlive: () => false,
        lmMbSteersLiving: () => false,
        lmMbSlotOf: (u: { slotId?: number }) => u.slotId || 0,
        lmMbPlayers: { releaseAll() { }, selectPlayer() { } },
        lmMbSyncExists() { },
        lmSetMbUnit() { },
        lmMbPlayerEvent() { },
        application: { _lmMmView: { at: 777 }, showMenu() { }, _lmLifeInputEnd() { } },
        console: { error() { } }
    };
    const wsLmInst: Record<string, unknown> = {
        play: true,
        _lmFollowRetire(prefix: string) { retiredPrefixes.push(prefix); return 1; },
        _lmStopObj: null
    };
    wsStopCtx['window'] = wsStopCtx;
    vm.createContext(wsStopCtx);
    vm.runInContext('Object.assign(window, { legendmod: null });', wsStopCtx);
    wsStopCtx['legendmod'] = wsLmInst;
    vm.runInContext('Object.assign(legendmod, {' + mbStopFn + '});', wsStopCtx);
    (wsLmInst as { _lmMbStop(): number })._lmMbStop();
    check('#186 R11: disabling Multibox immediately retires unit follow views and resets _lmMmView.at while keeping Full Map tiles',
        retiredPrefixes.join() === 'u2:9' && (wsStopCtx['application'] as { _lmMmView: { at: number } })._lmMmView.at === 0 &&
        spectArr.length === 1 && spectArr[0] === tileObj,
        JSON.stringify({ retiredPrefixes, mmAt: (wsStopCtx['application'] as { _lmMmView: { at: number } })._lmMmView.at, left: spectArr.length }));
}

/* Spect.respawn / unit-socket.connect refusal (unitCan false or _lmNoUnitServer) drops pending focus flags */
if (groups.on()) {
    const spSrc = fs.readFileSync('LMexpress/engine/spect.js', 'utf8');
    const usktSrc = fs.readFileSync('LMexpress/engine/spect/unit-socket.js', 'utf8');
    const uspwnSrc = fs.readFileSync('LMexpress/engine/spect/unit-spawn.js', 'utf8');
    let noSrv = false, allowCan = false;
    function SpCtor() { }
    SpCtor.prototype = {};
    (SpCtor as unknown as { _lmNoUnitServer: () => boolean })._lmNoUnitServer = () => noSrv;
    const spCtx: Record<string, unknown> = {
        window: null, Spect: SpCtor, WebSocket: { CONNECTING: 0 }, legendmod: { ws: 'wss://eu.arena' },
        Date, Math, console: { warn() { }, error() { }, log() { } },
        lmMbPlayers: { ST: { RESPAWN_REQUESTED: 'respawn', CONNECTING: 'connect' }, isCurrent: () => true, unitCan: () => allowCan },
        lmSpectNextGen: () => 2,
        /* the focus choice's steady clock (mb-players.js, #266 FX-MB-09) */
        lmMbWantNow: () => Date.now(),
        _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d))
    };
    spCtx['window'] = spCtx;
    vm.createContext(spCtx);
    const respawnFn = sourceAst.symbols(spSrc, 'spect.js').members('respawn');
    const connectFn = sourceAst.symbols(usktSrc, 'unit-socket.js').members('connect');
    const uspwn = sourceAst.symbols(uspwnSrc, 'unit-spawn.js');
    const dropFn = uspwn.members('_lmFocusDrop'), lifeFns = ['_lmLifeMark', '_lmOwnsLife', '_lmDeadWait'].map((m) => uspwn.members(m));
    vm.runInContext('Object.assign(Spect.prototype, {' + [respawnFn, connectFn, dropFn].concat(lifeFns).join(',\n') + '});', spCtx);
    const mkUnit = () => Object.assign(new (SpCtor as unknown as { new(): Record<string, unknown> })(), {
        player: true, active: false, number: 1, slotId: 2, slotEpoch: 1, connectionGeneration: 1, _lmLife: 1,
        socket: null, _lmFocusOnSpawn: true, _lmWantFocusAt: Date.now(),
        isSocketOpen: () => false, _lmUnitSync() { }, _lmLoginEnd() { },
        _lmElInitialPending: () => false, _lmSpawnReady: () => true, _lmLoginWaits: () => false
    });
    const uCan = mkUnit();
    (uCan['respawn'] as () => void).call(uCan);
    const canDropOk = uCan._lmFocusOnSpawn === false && uCan._lmWantFocusAt === 0;
    allowCan = true; noSrv = true;
    const uSrv = mkUnit();
    (uSrv['respawn'] as () => void).call(uSrv);
    const srvDropOk = uSrv._lmFocusOnSpawn === false && uSrv._lmWantFocusAt === 0;
    check('respawn/connect refusal (unitCan=false or _lmNoUnitServer) drops _lmFocusOnSpawn and _lmWantFocusAt',
        canDropOk && srvDropOk, JSON.stringify({ canDropOk, srvDropOk }));
}

if (groups.on()) {
    const e = LCW.end();
    check('LC end: every scenario of ' + e.contexts + ' contexts ends with 0 illegal unit steps and 0 drift (lmMbPlayers.unitTo enforcing)', e.contexts > 0 && !e.illegal && !e.drift, e.illegal + ' illegal, ' + e.drift + ' drift, last ' + e.last);
}
groups.at('mobile');
/* Browser-only mobile geometry and pen input use the real production helpers. */
if (groups.on()) {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'LMmobile', 'LMmobile.js'), 'utf8');
    const ast = sourceAst.symbols(src, 'LMmobile.js');
    const ctx = vm.createContext({ _lmmTouchOnly: true, window: { innerWidth: 820, innerHeight: 400,
        viewport: { segments: [{ left: 0, top: 0, right: 400, bottom: 400, width: 400, height: 400 },
            { left: 420, top: 0, right: 820, bottom: 400, width: 400, height: 400 }] }, visualViewport: null },
        mbSafeInsets: () => ({ l: 0, t: 0, r: 0, b: 0 }) });
    vm.runInContext(['mobileSegments', 'mbViewport', 'fitMobileSegment'].map(n => ast.symbol(n)).join('\n'), ctx);
    const fitted = vm.runInContext('fitMobileSegment({x:375,y:40,w:100,h:50})', ctx) as { x: number; w: number };
    const left = vm.runInContext('mbViewport({x:100,y:100})', ctx) as { right: number };
    const right = vm.runInContext('mbViewport({x:700,y:100})', ctx) as { left: number };
    const fallback = vm.runInContext('window.viewport = null; fitMobileSegment({x:375,y:40,w:100,h:50})', ctx) as { x: number; w: number };
    check('mobile hinge: controls and anchored popup bounds avoid segmented gap, unsupported browsers keep original geometry',
        left.right <= 400 && right.left >= 420 && (fitted.x >= 420 || fitted.x + fitted.w <= 400) && fallback.x === 375 && fallback.w === 100,
        JSON.stringify({ left, right, fitted, fallback }));
    const aims: number[][] = []; let cancels = 0, valid = true;
    const pen = vm.createContext({ penId: 7, penStamp: {}, penMode: () => true, mbDeferredBlocked: () => false,
        mbInputValid: () => valid, window: { innerWidth: 200, innerHeight: 100 }, mouseAt: (x: number, y: number) => aims.push([x, y]),
        cancelPen: () => { cancels++; } });
    vm.runInContext(ast.symbol('penMove'), pen);
    vm.runInContext('penMove({pointerId:7,clientX:140,clientY:50,pressure:0.25,stopImmediatePropagation(){}}); penMove({pointerId:7,clientX:140,clientY:50,pressure:0.75,stopImmediatePropagation(){}})', pen);
    valid = false;
    vm.runInContext('penMove({pointerId:7,clientX:140,clientY:50,pressure:1,stopImmediatePropagation(){}})', pen);
    check('mobile stylus: pressure scales aim distance, invalid session cancels without sending new aim',
        aims.length === 2 && aims[0]?.[0] === 130 && aims[1]?.[0] === 150 && cancels === 1, JSON.stringify(aims));
    /* #202: stylus aiming also on hybrid pen devices and in the native apps (owner 2026-12-12); the pen's barrel/eraser
     * buttons reach the existing mouse-button bindings; phone-only UI off while a mouse is connected (any-hover: a
     * stylus is a fine pointer that does not hover, a mouse, trackpad or DeX hovers) */
    const media = (q: string) => ({ matches: q === '(any-hover: hover)' ? vm.runInContext('hover', dev) === true : q === '(any-pointer: fine)' ? vm.runInContext('fine', dev) === true : false });
    const dev = vm.createContext({ _lmmTouchOnly: false, window: { _lmTouchHybrid: true, matchMedia: media } as Record<string, unknown>,
        prefs: { penAim: true }, _lmLastPtrType: 'pen', penId: null as number | null, fine: false, hover: false, matchMedia: media });
    vm.runInContext(['penMode', 'penOwnsMouse', 'phoneOnlyUi'].map(n => ast.symbol(n)).join('\n'), dev);
    const run = (code: string) => vm.runInContext(code, dev) as boolean;
    const hybridPen = run('penMode()');
    const owns = run("penOwnsMouse({isTrusted:true,type:'mousemove',button:0}) && penOwnsMouse({isTrusted:true,type:'mousedown',button:0})");
    const barrel = run("!penOwnsMouse({isTrusted:true,type:'mousedown',button:2}) && !penOwnsMouse({isTrusted:true,type:'mouseup',button:2}) && !penOwnsMouse({isTrusted:true,type:'mousedown',button:5})");
    const mouseFree = run("_lmLastPtrType = 'mouse'; var r = !penOwnsMouse({isTrusted:true,type:'mousemove',button:0}); _lmLastPtrType = 'pen'; r");
    const native = run("window.lmxNative = {}; var r = penMode(); delete window.lmxNative; r");
    const off = run("prefs.penAim = false; var r = !penMode() && !penOwnsMouse({isTrusted:true,type:'mousemove',button:0}); prefs.penAim = true; r");
    const hybridNoPhoneUi = run('!phoneOnlyUi()');
    const phoneUi = run('_lmmTouchOnly = true; fine = false; hover = false; phoneOnlyUi()');
    /* pass 3: a phone with a stylus (S Pen) stays a phone: pen input (pen pointer events, a pen down) does not
     * switch the phone-only UI off, only the hover query that a mouse or DeX turns on; also when the browser
     * counts the S Pen as a fine pointer (Chromium on Android): it does not hover */
    const penPhoneUi = run("_lmmTouchOnly = true; fine = false; _lmLastPtrType = 'pen'; penId = 3; var r = phoneOnlyUi(); penId = null; r");
    const sPenFineUi = run('_lmmTouchOnly = true; fine = true; hover = false; phoneOnlyUi()');
    const dexUi = run('fine = true; hover = true; !phoneOnlyUi()');
    /* #202 review R01: a real mouse is never the pen's, also while the pen is down (its pointer event set
     * _lmLastPtrType first; a click carries its own pointerType): its moves and its left release pass; the
     * pen's own compatibility events stay owned */
    const mouseWhilePen = run("penId = 3; _lmLastPtrType = 'mouse'; var r = !penOwnsMouse({isTrusted:true,type:'mousemove',button:0}) && !penOwnsMouse({isTrusted:true,type:'mousedown',button:0}) && " +
        "!penOwnsMouse({isTrusted:true,type:'mouseup',button:0}); _lmLastPtrType = 'pen'; r = r && penOwnsMouse({isTrusted:true,type:'mousemove',button:0}) && " +
        "!penOwnsMouse({isTrusted:true,type:'click',button:0,pointerType:'mouse'}) && penOwnsMouse({isTrusted:true,type:'click',button:0,pointerType:'pen'}); penId = null; r");
    check('#202 stylus on hybrid pen devices and in the native apps, barrel/eraser buttons reach mouse bindings, mouse untouched (also while the pen is down); phone-only UI off with a mouse (DeX), kept with a stylus (also an S Pen counted as a fine pointer)',
        hybridPen && owns && barrel && mouseFree && mouseWhilePen && native && off && hybridNoPhoneUi && phoneUi && penPhoneUi && sPenFineUi && dexUi,
        JSON.stringify({ hybridPen, owns, barrel, mouseFree, mouseWhilePen, native, off, hybridNoPhoneUi, phoneUi, penPhoneUi, sPenFineUi, dexUi }));
    /* #202 review R02: the landscape lock is asked only if the device is still a phone when the fullscreen
     * arrives (a mouse or DeX may come meanwhile), and a lock this page asked is released when a mouse comes;
     * the fullscreen itself stays (the real goFullscreenLandscape / hoverChanged, a synchronous promise stand-in) */
    type Def = { then(f?: (v: unknown) => unknown, r?: (e: unknown) => unknown): Def; catch(r?: (e: unknown) => unknown): Def; resolve(v?: unknown): void; reject(e?: unknown): void };
    const def = (): Def => {
        const cbs: ((ok: boolean, v: unknown) => void)[] = [];
        let state = 0, value: unknown;
        const settle = (st: number, v: unknown) => { if (state) return; state = st; value = v; cbs.splice(0).forEach((c) => c(st === 1, v)); };
        const self: Def = {
            then(f, r) {
                const n = def();
                const go = (ok: boolean, v: unknown) => {
                    const h = ok ? f : r;
                    if (!h) { if (ok) n.resolve(v); else n.reject(v); return; }
                    let out: unknown;
                    try { out = h(v); } catch (e) { n.reject(e); return; }
                    if (out && typeof (out as Def).then === 'function') (out as Def).then((x) => { n.resolve(x); return x; }, (e) => { n.reject(e); return undefined; });
                    else n.resolve(out);
                };
                if (state) go(state === 1, value); else cbs.push(go);
                return n;
            },
            catch(r) { return self.then(undefined, r); },
            resolve(v) { settle(1, v); },
            reject(e) { settle(2, e); }
        };
        return self;
    };
    let fsArrive: (() => void) | null = null;
    const fsDoc = { hidden: false, fullscreenElement: null as unknown, exits: 0, exitFullscreen() { this.exits++; }, addEventListener() { },
        documentElement: { requestFullscreen() { const d = def(); fsArrive = () => { fsDoc.fullscreenElement = {}; d.resolve(); }; return d; } } };
    /* auto: the lock arrives at once; else it waits for lockDef (#202 review R05: the lock is asynchronous too) */
    let lockDef: Def | null = null;
    const orient = { locks: 0, unlocks: 0, auto: true, lock() { this.locks++; const d = def(); if (this.auto) d.resolve(); else lockDef = d; return d; }, unlock() { this.unlocks++; } };
    const fsWin = { innerWidth: 400, innerHeight: 800 } as Record<string, unknown>;
    const fsc = vm.createContext({ _lmmTouchOnly: true, fullscreenPending: false, landscapeLocked: false, lockSeq: 0, lockAsked: 0, hover: false, document: fsDoc,
        screen: { orientation: orient }, window: fsWin, Math, Promise: { resolve: (v: unknown) => v }, checkOrientation: () => { },
        matchMedia: (q: string) => ({ matches: q === '(any-hover: hover)' ? vm.runInContext('hover', fsc) === true : false }) });
    fsWin['matchMedia'] = (fsc as { matchMedia: unknown }).matchMedia;
    vm.runInContext(['phoneOnlyUi', 'landscapeWanted', 'unlockOrientation', 'releaseLandscape', 'goFullscreenLandscape', 'hoverChanged', 'fullscreenLeft', 'viewportChanged'].map(n => ast.symbol(n)).join('\n'), fsc);
    const fsv = (code: string) => vm.runInContext(code, fsc) as unknown;
    vm.runInContext('goFullscreenLandscape(); hover = true;', fsc);
    (fsArrive as (() => void) | null)?.();
    const raced = orient.locks === 0 && fsv('landscapeLocked') === false && fsv('fullscreenPending') === false;
    vm.runInContext('hover = false;', fsc); fsDoc.fullscreenElement = null;
    vm.runInContext('goFullscreenLandscape();', fsc);
    (fsArrive as (() => void) | null)?.();
    const locked = orient.locks === 1 && fsv('landscapeLocked') === true;
    vm.runInContext('hover = true; hoverChanged(); hoverChanged();', fsc);
    const released = orient.unlocks === 1 && fsv('landscapeLocked') === false && fsDoc.exits === 0 && fsDoc.fullscreenElement !== null;
    check('#202 review R02: no landscape lock when a mouse or DeX arrives while the fullscreen is asked; a mouse releases the lock this page asked, the fullscreen stays',
        raced && locked && released, JSON.stringify({ raced, locked, released, locks: orient.locks, unlocks: orient.unlocks }));
    /* #202 review R05: the lock's own promise. A mouse while the lock is pending: it is let go once when it arrives
     * (never kept, the fullscreen stays); a window grown to tablet size while the fullscreen is asked: no lock; a
     * refused lock: nothing held, nothing unlocked; the fullscreen left: nothing owned any more (no unlock, a later
     * lock is the page's own again); a hidden page when the lock arrives: let go */
    const cycle = (before?: () => void, during?: () => void, settle?: (d: Def) => void) => {
        vm.runInContext('hover = false;', fsc); fsDoc.fullscreenElement = null; fsDoc.hidden = false; fsWin['innerWidth'] = 400; fsWin['innerHeight'] = 800;
        orient.auto = false; lockDef = null;
        vm.runInContext('goFullscreenLandscape();', fsc);
        if (before) before();
        (fsArrive as (() => void) | null)?.();
        if (during) during();
        if (lockDef && settle) settle(lockDef);
    };
    let u0 = orient.unlocks, l0 = orient.locks;
    let pendingUnlocks = -1;
    cycle(undefined, () => { vm.runInContext('hover = true; hoverChanged();', fsc); pendingUnlocks = orient.unlocks - u0; }, (d) => d.resolve());
    const lateLock = orient.locks === l0 + 1 && pendingUnlocks === 0 && orient.unlocks === u0 + 1 && fsv('landscapeLocked') === false &&
        fsv('fullscreenPending') === false && fsDoc.exits === 0 && fsDoc.fullscreenElement !== null;
    l0 = orient.locks; u0 = orient.unlocks;
    cycle(() => { fsWin['innerWidth'] = 900; fsWin['innerHeight'] = 1000; });
    const tablet = orient.locks === l0 && fsv('landscapeLocked') === false && fsv('fullscreenPending') === false;
    l0 = orient.locks; u0 = orient.unlocks;
    cycle(undefined, undefined, (d) => d.reject(new Error('refused')));
    const refused = orient.locks === l0 + 1 && orient.unlocks === u0 && fsv('landscapeLocked') === false && fsv('fullscreenPending') === false;
    l0 = orient.locks; u0 = orient.unlocks;
    cycle(undefined, undefined, (d) => d.resolve());
    const heldAgain = fsv('landscapeLocked') === true;
    fsDoc.fullscreenElement = null; vm.runInContext('fullscreenLeft(); hover = true; hoverChanged();', fsc);
    const fsLeft = heldAgain && fsv('landscapeLocked') === false && orient.unlocks === u0;
    l0 = orient.locks; u0 = orient.unlocks;
    cycle(undefined, () => { fsDoc.hidden = true; }, (d) => d.resolve());
    const hiddenGo = orient.locks === l0 + 1 && orient.unlocks === u0 + 1 && fsv('landscapeLocked') === false;
    l0 = orient.locks; u0 = orient.unlocks;
    cycle(undefined, undefined, (d) => d.resolve());
    const again = orient.locks === l0 + 1 && orient.unlocks === u0 && fsv('landscapeLocked') === true;
    check('#202 review R05: a landscape lock still pending when a mouse or DeX comes is let go once when it arrives (the fullscreen stays); no lock for a window grown to tablet size meanwhile; a refused lock holds nothing; the fullscreen left owns no lock (no unlock); a page hidden meanwhile lets it go; the next cycle locks again',
        lateLock && tablet && refused && fsLeft && hiddenGo && again, JSON.stringify({ lateLock, pendingUnlocks, tablet, refused, fsLeft, hiddenGo, again, locks: orient.locks, unlocks: orient.unlocks }));
    /* #202 review R07: a held lock and a resize (the real viewportChanged, the resize and orientationchange handler).
     * Still phone-sized: kept. Grown to tablet size: let go once, the fullscreen stays; more resizes and a later mouse
     * unlock nothing more; the fullscreen left owns nothing; a new cycle locks again. A hidden page decides nothing.
     * A pending lock with a tablet-sized resize is let go when it arrives */
    const fsv7 = (w: number, h: number) => { fsWin['innerWidth'] = w; fsWin['innerHeight'] = h; vm.runInContext('viewportChanged();', fsc); };
    l0 = orient.locks; u0 = orient.unlocks;
    cycle(undefined, undefined, (d) => d.resolve());
    fsv7(800, 400); fsv7(400, 700);
    const phoneResizeKept = orient.locks === l0 + 1 && orient.unlocks === u0 && fsv('landscapeLocked') === true;
    fsDoc.hidden = true; fsv7(900, 1000); const hiddenKept = orient.unlocks === u0 && fsv('landscapeLocked') === true; fsDoc.hidden = false;
    fsv7(900, 1000);
    const tabletLetGo = orient.unlocks === u0 + 1 && fsv('landscapeLocked') === false && fsDoc.exits === 0 && fsDoc.fullscreenElement !== null;
    fsv7(1000, 900); fsv7(400, 800); vm.runInContext('hover = true; hoverChanged();', fsc);
    const noMore = orient.unlocks === u0 + 1;
    fsDoc.fullscreenElement = null; vm.runInContext('fullscreenLeft();', fsc); fsv7(400, 800);
    const leftNoUnlock = orient.unlocks === u0 + 1 && fsv('landscapeLocked') === false;
    l0 = orient.locks; u0 = orient.unlocks;
    cycle(undefined, undefined, (d) => d.resolve());
    const relocked = orient.locks === l0 + 1 && fsv('landscapeLocked') === true;
    fsDoc.fullscreenElement = null; vm.runInContext('fullscreenLeft();', fsc);
    l0 = orient.locks; u0 = orient.unlocks;
    cycle(undefined, () => { fsv7(900, 1000); }, (d) => d.resolve());
    const pendingTablet = orient.locks === l0 + 1 && orient.unlocks === u0 + 1 && fsv('landscapeLocked') === false && fsDoc.fullscreenElement !== null;
    check('#202 review R07: a held landscape lock is let go once when a resize or rotation makes the window tablet-sized (the fullscreen stays); a phone-sized resize and a hidden page keep it; more resizes, a later mouse and leaving the fullscreen unlock nothing more; the next cycle locks again; a pending lock with a tablet-sized resize is let go when it arrives',
        phoneResizeKept && hiddenKept && tabletLetGo && noMore && leftNoUnlock && relocked && pendingTablet,
        JSON.stringify({ phoneResizeKept, hiddenKept, tabletLetGo, noMore, leftNoUnlock, relocked, pendingTablet, locks: orient.locks, unlocks: orient.unlocks }));
}
/* #218 browser check 9: with the menu (or Mod Info in its place) open, the left drawer row itself takes no taps; its
 * buttons took none, but the row's own box (gaps, second line) still took the taps of Mod Info's cards in landscape */
if (groups.on()) {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'LMmobile', 'LMmobile.js'), 'utf8');
    check('#218 the drawer row takes no taps while the menu is open (.lm-menu #lm-drawer in the pointer-events:none rule)',
        /'\.lm-menu #lm-drawer,[^']*\{pointer-events:none!important\}'/.test(src), '');
}
/* #219 browser check (phone portrait, interface scale 0.58): the minimap shrank with the interface scale, the 4x / 16x
 * row above it reached left over the Split / Feed column (4x drawn over Split). repositionButtons now raises the row
 * above the column's drawn buttons when they meet; drawnBox is the box the drawn buttons cover */
if (groups.on()) {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'LMmobile', 'LMmobile.js'), 'utf8');
    const has = src.indexOf('function drawnBox(') >= 0;
    let union = '';
    if (has) {
        const ast = sourceAst.symbols(src, 'LMmobile.js');
        const ctx = vm.createContext({ Math });
        vm.runInContext(ast.symbol('drawnBox'), ctx);
        const b = (l: number, t: number, w: number, h: number) => ({ getBoundingClientRect: () => ({ left: l, top: t, right: l + w, bottom: t + h, width: w, height: h }) });
        const el = { querySelectorAll: () => [b(300, 700, 80, 80), b(0, 0, 0, 0), b(320, 790, 90, 90)] };
        const none = { querySelectorAll: () => [b(0, 0, 0, 0)] };
        union = JSON.stringify([vm.runInContext('drawnBox', ctx)(el), vm.runInContext('drawnBox', ctx)(none)]);
    }
    check('#219 the 4x / 16x row is raised above the Split / Feed column when they meet (drawnBox of both groups in repositionButtons)',
        has && /var rq0 = drawnBox\(rootR\), sq0 = drawnBox\(smallR\);/.test(src) && union === JSON.stringify([{ left: 300, top: 700, right: 410, bottom: 880 }, null]), union);
}
/* #219 the phone's interface pinch and HUD sizes (the real LMmobile.js): a two-finger pinch on the open menu or a window
 * changes the interface scale (one owner, document capture phase), never on a field, a slider or the game; the HUD boxes'
 * phone sizes and the windows follow the one interface scale exactly once */
if (groups.on()) {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'LMmobile', 'LMmobile.js'), 'utf8');
    const ast = sourceAst.symbols(src, 'LMmobile.js');
    const win: Record<string, unknown> = {};
    const ctx = vm.createContext({ window: win, Math, isFinite });
    let pubs = 0;
    win['Settings'] = { setHudScale: () => { pubs++; } };
    const ctx2 = ctx;
    vm.runInContext('var uiShown = -1;\n' + ['pinchUiTarget', 'uiRel', 'uiScaleTf', 'uiScaleSync'].map(n => ast.symbol(n)).join('\n'), ctx2);
    const el = (...m: string[]) => ({ nodeType: 1, closest(sel: string) { return sel.split(',').some((x) => m.indexOf(x.trim()) >= 0) ? this : null; } });
    const at = (t: unknown, menu: boolean) => (vm.runInContext('pinchUiTarget', ctx) as (t: unknown, m: boolean) => boolean)(t, menu);
    const pinch = {
        window: at(el('.lm-modal-container'), false), modInfo: at(el('.modal.lm-promo'), false), backdrop: at(el('.lm-modal-overlay'), false),
        textInWindow: at({ nodeType: 3, parentElement: el('.lm-modal-container') }, false), menuOpen: at(el('#overlays'), true),
        slider: !at(el('.lm-modal-container', 'input'), false), select: !at(el('#overlays', 'select'), true), menuClosed: !at(el('#overlays'), false),
        game: !at(el(), false), editor: !at(el('#lm-ctl-editor'), true), none: !at(null, true),
        /* UI219-R01: Export/Import is a window too, its text boxes keep their own touch */
        expImp: at(el('#exp-imp'), false), expImpText: !at(el('#exp-imp', 'textarea'), false),
        /* UI219-R03: Settings History (its box in its own backdrop) with the menu open and closed; its fields keep their touch */
        history: at(el('#lm-history-backdrop', '#lm-history-box'), false) && at(el('#lm-history-backdrop'), true) && !at(el('#lm-history-backdrop', 'input'), false)
    };
    /* a rotation that changes the interface scale publishes it again once (setHudScale), an unchanged one does not */
    win['lmUiScale'] = () => 1; vm.runInContext('uiScaleSync(); uiScaleSync();', ctx);
    win['lmUiScale'] = () => 0.95; vm.runInContext('uiScaleSync();', ctx);
    const syncOk = pubs === 2;
    const tf = (base: number, r: unknown) => { win['lmUiScale'] = r === undefined ? undefined : () => r; return vm.runInContext('uiScaleTf(' + base + ')', ctx) as string; };
    const scale = { small: tf(0.75, 0.667), tablet: tf(0.9, 0.5), none: tf(0.75, undefined), bad: tf(0.65, NaN), def: tf(0.5, 1) };
    const scaleOk = scale.small === 'scale(0.5)' && scale.tablet === 'scale(0.45)' && scale.none === 'scale(0.75)' && scale.bad === 'scale(0.65)' && scale.def === 'scale(0.5)';
    /* the phone stylesheet: each HUD box at its phone size times --lm-ui-scale (none left at a fixed size), the windows
     * at --lm-win-scale only while lm-ui-scaled is on, one box per window (no nesting, not inside a scaled dialog) */
    const hudRules = ['#minimap-hud', '#leaderboard-hud', '#top5-hud', '#stats-hud', '#time-hud', '#target-panel-hud,#target-hud'];
    const sheet = {
        hud: hudRules.filter((sel) => !new RegExp("'" + sel.replace(/[#,-]/g, (c) => '\\' + c) + "\\{position:fixed!important;[^']*'\\s*\\+\\s*'transform:(translate(X)?\\([^)]*\\) )?scale\\(calc\\(0\\.(5|75) \\* var\\(--lm-ui-scale,1\\)\\)\\)!important").test(src.replace(/\/\*[\s\S]*?\*\//g, ''))),
        fixedLeft: /'transform:(translate[^']*)?scale\(0\.(5|75)\)!important/.test(src),
        windows: src.indexOf("'html.lm-ui-scaled .lm-modal-container:not(.lm-modal-container .lm-modal-container):not(.lm-promo .lm-modal-container){scale:var(--lm-win-scale,1)}'") > 0 &&
            src.indexOf("'html.lm-ui-scaled body>.lm-modal-container{transform-origin:0 0}'") > 0 && src.indexOf("'html.lm-ui-scaled .modal.lm-promo .modal-dialog{scale:var(--lm-win-scale,1);transform-origin:50% 0}'") > 0,
        /* UI219-R01: Export/Import at the same scale from its top left (centred by its translateX(-50%)), its
         * full-screen dim (its box shadow) grown by the same factor */
        expImp: src.indexOf("'html.lm-ui-scaled #exp-imp{scale:var(--lm-win-scale,1);transform-origin:0 0;box-shadow:0 0 0 calc(100vmax / var(--lm-win-scale,1)) rgba(0,0,0,.55),0 8px 32px rgba(0,0,0,.5)}'") > 0
    };
    /* UI219-R03: the Settings History box (not its backdrop) at the same scale, about its centre (the backdrop centres it) */
    const history = src.indexOf("'html.lm-ui-scaled #lm-history-box{scale:var(--lm-win-scale,1)}'") > 0 && !/lm-ui-scaled #lm-history-backdrop\{/.test(src);
    const sheetOk = sheet.hud.length === 0 && !sheet.fixedLeft && sheet.windows && sheet.expImp && history;
    /* the inline sizes: the fitted leaderboard, the tablet boxes and a collapsed minimap times the scale; one pinch
     * owner for the menu and the windows (the old #overlays listeners are gone); the phone HUD refits on a change */
    const fitLb = ast.symbol('fitLeaderboard'), tab = ast.symbol('tabletAware');
    const inline = {
        lb: /base = \(parseFloat\([^;]*\) \|\| 0\.75\) \* rel/.test(fitLb) && /Math\.max\(0\.5 \* rel,/.test(fitLb),
        tablet: /uiScaleTf\(0\.9\)/.test(tab) && /uiScaleTf\(0\.65\)/.test(tab) && !/'scale\(0\.(9|65)\)'/.test(tab),
        collapse: /uiScaleTf\(parseFloat\(mmBase\) \|\| 0\.5\)/.test(src) && !/'scale\(' \+ \(mmNeed\(mm\)\.dataset/.test(src),
        oneOwner: !/menuLayer\.addEventListener/.test(src) && /document\.addEventListener\('touchstart', function \(e\) \{\s*mDist = e\.touches\.length === 2 && pinchUiTarget\(/.test(src) &&
            (src.match(/document\.addEventListener\('touch(start|move|end|cancel)', function[\s\S]{0,1500}?\{ capture: true, passive: (true|false) \}\);/g) || []).filter((x) => /mDist/.test(x)).length === 4,
        refit: /uiScaleChanged: function \(\) \{\s*uiShown = uiRel\(\);\s*if \(uiRaf\)\s*return;\s*uiRaf = requestAnimationFrame\(function \(\) \{ uiRaf = 0; repositionButtons\(\); placedWindowsOnScreen\(\); \}\);/.test(src)
    };
    /* UI219-R02: the same refit puts a window the player placed back on screen through its own owner (Replay
     * Studio's keepOnScreen); none loaded, or one that throws, changes nothing else */
    vm.runInContext(ast.symbol('placedWindowsOnScreen'), ctx);
    let kept = 0, recentred = 0;
    vm.runInContext('placedWindowsOnScreen();', ctx);
    win['LMReplayStudio'] = { ui: { keepOnScreen: () => { kept++; } } };
    /* UI219-R05: and centres the open themed dialogs again (promo.js promoRecentre); a throwing one changes nothing else */
    win['LM'] = { ui: { promoRecentre: () => { recentred++; } } };
    vm.runInContext('placedWindowsOnScreen();', ctx);
    win['LM'] = { ui: { promoRecentre: () => { throw new Error('fixture'); } } };
    win['LMReplayStudio'] = { ui: { keepOnScreen: () => { throw new Error('fixture'); } } };
    vm.runInContext('placedWindowsOnScreen();', ctx);
    delete win['LMReplayStudio'];
    delete win['LM'];
    inline.refit = inline.refit && kept === 1 && recentred === 1;
    /* UI219-R05: the real promoRecentre / centre of promo.js: an open dialog the player did not drag is centred for its new
     * drawn height (400 px screen: 300 -> top 20, then drawn 100 -> top 120); a dragged one and a hidden one keep their top */
    {
        const psrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'modules', 'ui', 'promo.js'), 'utf8');
        const past = sourceAst.symbols(psrc, 'promo.js');
        type Dlg = { h: number, dragged: string | undefined, top: string };
        type Modal = { visible: boolean, dlg: Dlg };
        const mk = (visible: boolean, dragged?: string): Modal => ({ visible, dlg: { h: 300, dragged, top: 'x' } });
        const modals = [mk(true), mk(true, '1'), mk(false)];
        const wrapDlg = (d: Dlg) => ({ length: 1, 0: { getBoundingClientRect: () => ({ height: d.h }) }, first() { return this; }, attr: (k: string) => (k === 'data-lm-dragged' ? d.dragged : undefined), outerHeight: () => d.h, css: (k: string, v: string) => { if (k === 'top') d.top = v; } });
        const fakeJq = (q: unknown) => q === '.modal.lm-promo'
            ? { each(f: (this: Modal) => void) { modals.forEach((m) => f.call(m)); } }
            : { is: (x: string) => x === ':visible' && (q as Modal).visible, find: () => wrapDlg((q as Modal).dlg) };
        const pctx = vm.createContext({ $: fakeJq, Math, window: { innerHeight: 400 } });
        let prc: Record<string, string> = {};
        try {
            vm.runInContext(past.symbol('centre') + '\n' + past.symbol('promoRecentre'), pctx);
            vm.runInContext('promoRecentre()', pctx);
            const first = modals[0]!.dlg.top;
            modals.forEach((m) => { m.dlg.h = 100; });
            vm.runInContext('promoRecentre()', pctx);
            prc = { first, after: modals[0]!.dlg.top, dragged: modals[1]!.dlg.top, hidden: modals[2]!.dlg.top };
        } catch (e) { prc = { error: String(e) }; }
        check('#219 UI219-R05 an open themed dialog is centred again after a scale change (not a dragged or hidden one); the drag end marks it dragged: ' + JSON.stringify(prc),
            prc['first'] === '20px' && prc['after'] === '120px' && prc['dragged'] === 'x' && prc['hidden'] === 'x' &&
            /stop: function \(\) \{\s*d\.attr\('data-lm-dragged', '1'\);\s*\}/.test(psrc));
    }
    check('#219 phone interface scale: a two-finger pinch on the menu or a window (not a field, slider, the game or an editor) has one owner; the HUD boxes, tablet sizes, fitted leaderboard and collapsed minimap are their phone size times the interface scale once; windows follow --lm-win-scale',
        Object.values(pinch).every(Boolean) && syncOk && scaleOk && sheetOk && Object.values(inline).every(Boolean), JSON.stringify({ pinch, pubs, scale, sheet, inline }));
    /* the real fitLeaderboard: a HUD layout that takes the phone leaderboard also takes away the tighter rows
     * (lm-lb-fit) an earlier fit gave it, and leaves the layout's transform alone; the layout ended, the fit applies again */
    const cls = new Set<string>(), lbTfs: string[] = [];
    const rr = (l: number, t: number, w: number, h: number) => ({ left: l, top: t, right: l + w, bottom: t + h, width: w, height: h });
    const lbEl = {
        dataset: {}, offsetWidth: 100, offsetHeight: 400, querySelector: () => null,
        classList: { add: (c: string) => { cls.add(c); }, remove: (c: string) => { cls.delete(c); } },
        style: { getPropertyValue: () => '', setProperty: (_p: string, v: string) => { lbTfs.push(v); } },
        getBoundingClientRect: () => rr(500, 0, 100, 400)
    };
    const mmEl = { getBoundingClientRect: () => rr(500, 200, 100, 100) };
    let owns = false;
    const fctx = vm.createContext({
        Math, isFinite, parseFloat, Infinity, _lmmTouchOnly: true, prefs: { lbCompact: false },
        window: { LMHudEditor: { owns: (id: string) => owns && id === 'leaderboard' } },
        document: { getElementById: (id: string) => (id === 'leaderboard-hud' ? lbEl : id === 'minimap-hud' ? mmEl : null) }
    });
    vm.runInContext(['mmNeed', 'uiRel', 'lbRows', 'fitLeaderboard'].map((n) => ast.symbol(n)).join('\n'), fctx);
    const fitRun = () => { vm.runInContext('fitLeaderboard()', fctx); return { fit: cls.has('lm-lb-fit'), tfs: lbTfs.length }; };
    const lbFit = { free: fitRun(), owned: (owns = true, fitRun()), ended: (owns = false, fitRun()) };
    check('#219 a HUD layout that takes the phone leaderboard drops the fit\'s tighter rows (lm-lb-fit) and leaves its transform to the layout; the layout ended, the fit applies again',
        lbFit.free.fit && lbFit.free.tfs === 1 && !lbFit.owned.fit && lbFit.owned.tfs === 1 && lbFit.ended.fit && lbFit.ended.tfs === 2, JSON.stringify(lbFit));
}

/* FM-VIEW (owner report 2026-12-12: spectating the whole map with Full Map, no Multibox, no 3D, cells
 * that exist hidden and shown again). The hide step hides a Full Map tile's copy that matches no copy
 * well inside the main server view (the main socket has every cell there: a late or stale copy). It
 * read that view from LM.srvViewMin/Max, which calMinMax writes under the cells, after the hide step:
 * the previous frame's pellet box grown by the camera point. A jump of the spectated view (a new top
 * player, a zoom) left the old view there for a frame, and a camera (opcode 17) applied a frame before
 * its world update grew it over the cells between the two: cells only the tiles saw there were drawn
 * by no connection. The real hide step (mbplayers scene: the main socket spectating, 4 tiles), the
 * real food store and the real calMinMax, run in render()'s order; the main socket's pellets change
 * the box as cell-index.js does (lmFoodBoxAdd / lmFoodBoxDrop). A and B fail on the old source. */
if (groups.on()) {
    type FvEnt = { copies: Map<number, { invisible: boolean; removed: boolean; _lmSrc: number }> };
    const s = MB.scene({ players: 1, fullMap: true, v4: posArgs[0], sp: posArgs[1] });
    const c = s.ctx as unknown as vm.Context & { lmFoodBoxAdd(a: unknown[], x: unknown): void; lmFoodBoxDrop(a: unknown[], x: unknown): void };
    const L = s.LM as unknown as Record<string, unknown> & { food: unknown[] };
    const root = path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core');
    vm.runInContext(fs.readFileSync(path.join(root, 'multibox', 'mb-food-store.js'), 'utf8'), c);
    const cm = block(fs.readFileSync(path.join(root, 'render', 'render-2d-borders-food.js'), 'utf8').replace(/\r\n/g, '\n'), '        calMinMax() {');
    vm.runInContext('var defaultSettings = window.defaultSettings = { foodSize: 5 }; var _fvDr = ({' + cm + '});', c);
    Object.assign(L, { integrity: true, play: false, viewXTrue: 0, viewYTrue: 0 });
    /* one frame as render() runs it: the world step (its hide step), then calMinMax under the cells */
    const frame = (): void => { L['_lmLastWorldUpdate'] = Date.now(); s.step(); vm.runInContext('_fvDr.calMinMax()', c); };
    const view = (cx: number): FvEnt[] => {
        const out: FvEnt[] = [];
        for (let x = -1000; x <= 1000; x += 250) for (let y = -600; y <= 600; y += 200) {
            const p = s.food({ x: cx + x, y, seenBy: [0] }) as unknown as FvEnt;
            c.lmFoodBoxAdd(L.food, p.copies.get(0));
            out.push(p);
        }
        return out;
    };
    const drop = (ps: FvEnt[]): void => { for (const p of ps) { const m = p.copies.get(0); s.gone(p as never); c.lmFoodBoxDrop(L.food, m); } };
    const vis = (e: FvEnt): string => [...e.copies.values()].filter((x) => !x.invisible && !x.removed).map((x) => x._lmSrc).join('+') || 'none';
    let pel = view(0);
    const e = s.enemy({ x: 400, y: 100, size: 60, name: 'E', seenBy: [0, 3] }) as unknown as FvEnt;
    frame(); frame();
    const before = vis(e);
    /* the spectated view jumps to x 4000: one world update takes view A (E's main copy, its pellets) out and puts view B in */
    drop(pel);
    s.unobserve(e as never, 0);
    pel = view(4000);
    L['viewXTrue'] = 4000;
    frame();
    const a1 = vis(e);
    frame();
    const a2 = vis(e);
    /* B: the camera (opcode 17) applied a frame before its world update (the world still at x 4000) */
    L['viewXTrue'] = -4000;
    frame();
    const g = s.enemy({ x: 1500, y: 100, size: 60, name: 'G', seenBy: [3] }) as unknown as FvEnt;
    frame();
    const b = vis(g), shown = Math.round(L['srvViewMinX'] as number);
    /* C (kept): a tile copy well inside the main view now that the main socket has no copy of is not drawn */
    const st = s.enemy({ x: 4300, y: 100, size: 60, name: 'S', seenBy: [3] }) as unknown as FvEnt;
    frame();
    const cc = vis(st);
    /* D: a cell in the seam of tiles 3 and 4 that one of them stops seeing is drawn by the other at once */
    const x = s.enemy({ x: -2500, y: 900, size: 40, name: 'X', seenBy: [3, 4] }) as unknown as FvEnt;
    frame();
    const d0 = vis(x);
    s.unobserve(x as never, +d0);
    frame();
    const d1 = vis(x);
    const fv = { before, a1, a2, b, shown, cc, d0, d1 };
    check('FM-VIEW: the hide step reads the main server view of now (the main socket\'s pellets, lmMainSrvView): A, a cell the main view left in a jump is drawn by its tile in the first frame after; B, a camera applied before its world update hides no tile-only cell between them; C, a tile copy well inside the main view that the main socket lacks stays hidden; D, a seam cell one tile drops is drawn by the other at once; the drawn viewport box keeps the camera point',
        before === '0' && a1 === '3' && a2 === '3' && b === '3' && shown < -4000 && cc === 'none' && (d0 === '3' || d0 === '4') && d1 === (d0 === '3' ? '4' : '3'), JSON.stringify(fv));
}

/* #240: the account of a profile (spect/mb-login.js, the real file): a binding is a reference only (no token
 * stored), checked on load; a replaced list keeps it only where the same profile stays; Guest and an account
 * given decide a unit's login alone (never another account in its place, said when not usable); an Automatic
 * player never takes an account given to another profile; a full bank keeps the given ones; the view is green
 * only for a login the server confirmed (P1: loginConfirmed on its open socket; a unit: _lmAccountReady). */
if (groups.on()) {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'spect', 'mb-login.js'), 'utf8');
    const far = Date.now() + 3600 * 1000;
    interface PaccUnit {
        slotId: number; number: number; player: boolean; integrity: boolean; connectionGeneration: number; prof: number;
        accessTokenSent: boolean; sent: string[]; spawned: string[]; ready: boolean; closedByUser?: boolean; _lmSpawnGen?: number;
        _lmPaccHold?: number; _lmPaccGen?: number; resumed: number;
        sendGplusToken(t: string): void; sendFbToken(t: string): void; _lmSpawn(k: string): boolean; _lmAccountReady(): boolean; getTheOppositeSocialToken(): void;
    }
    const scene = (accounts: Array<Record<string, unknown>>, bindings: Record<string, unknown> | null, master: Record<string, unknown>, session?: Record<string, string>, disk?: Record<string, string>) => {
        /* disk: the same localStorage again (a reload); session: this tab's sessionStorage (kept by a reload) */
        const store: Record<string, string> = disk || { lmMbAccounts: JSON.stringify(accounts) };
        if (bindings && !disk) store['lmMbProfileAcc'] = JSON.stringify(bindings);
        const sess: Record<string, string> = session || {};
        const toasts: string[] = [];
        const units: Record<number, PaccUnit> = {};
        /* the storage refusing the bindings' key (#240 review PACC-R03), the page's listeners (storage) */
        const flags = { get: false, set: false, remove: false };
        const listeners: Record<string, (ev: unknown) => void> = {};
        const lm: Record<string, unknown> = { serverType: 'agario', loginConfirmed: false, isSocketOpen: () => true,
            _connectSeq: 1, _lmAuthSentSeq: 1, _lmAuthAccountId: master['context'] === 'google' && typeof master['accessToken'] === 'string' && master['accessToken'].startsWith('jwt.') ? 'g:' + master['accessToken'].slice(4) : '',
            _lmAuthAccountProvider: master['context'] === 'google' ? 'google' : master['context'] === 'facebook' ? 'facebook' : '' };
        const ctx: Record<string, unknown> = {
            master, console: { log() { }, warn() { }, error() { } }, JSON, Date, Math, Array, Number, Object, isFinite, String,
            setInterval() { return 0; }, setTimeout() { return 0; }, clearTimeout() { }, addEventListener(t: string, f: (ev: unknown) => void) { listeners[t] = f; },
            localStorage: {
                getItem: (k: string) => { if (flags.get && k === 'lmMbProfileAcc') throw new Error('refused'); return k in store ? store[k] : null; },
                setItem(k: string, v: string) { if (flags.set && k === 'lmMbProfileAcc') throw new Error('quota'); store[k] = v; },
                removeItem(k: string) { if (flags.remove && k === 'lmMbProfileAcc') throw new Error('refused'); delete store[k]; }
            },
            sessionStorage: { getItem: (k: string) => (k in sess ? sess[k] : null), setItem(k: string, v: string) { sess[k] = v; }, removeItem(k: string) { delete sess[k]; } },
            document: { getElementById: () => null, addEventListener() { } },
            _lmDecodeJwtPayload: (t: unknown) => (typeof t === 'string' && t.indexOf('jwt.') === 0 ? { sub: t.slice(4), exp: Math.floor(far / 1000), name: 'N ' + t.slice(4) } : null),
            lmT: (k: string, a?: unknown[]) => k + (a ? '(' + a.join('|') + ')' : ''), _lmG1e: (s: string) => s,
            toastr: { warning(m: string) { toasts.push(m); }, info(m: string) { toasts.push(m); } },
            LM_MB_MAX_PLAYERS: 6, legendmod: lm,
            lmMbProfileIdx: (u: { slotId?: number; prof?: number } | null) => (!u || u === lm ? 0 : units[u.slotId || 0] ? units[u.slotId || 0].prof : -1),
            lmMbPlayers: { get: (sl: number) => units[sl] || null, isCurrent: () => true },
            application: { _lmMbSlotState: (sl: number) => (units[sl] ? 1 : 0) }
        };
        ctx['window'] = ctx;
        vm.createContext(ctx);
        vm.runInContext(src, ctx);
        const unit = (slot: number, prof: number): PaccUnit => {
            const u: PaccUnit = {
                slotId: slot, number: slot, player: true, integrity: true, connectionGeneration: 1, prof, accessTokenSent: false, sent: [], spawned: [], ready: false, resumed: 0,
                sendGplusToken(t: string) { this.sent.push(t); this.accessTokenSent = true; }, sendFbToken(t: string) { this.sent.push(t); this.accessTokenSent = true; },
                _lmSpawn(k: string) { this.spawned.push(k); return true; }, _lmAccountReady() { return this.ready; },
                /* the unit's login decision again (spect.js): only counted here */
                getTheOppositeSocialToken() { this.resumed++; }
            };
            units[slot] = u;
            return u;
        };
        const fn = <T>(n: string): T => ctx[n] as T;
        return { store, toasts, units, lm, ctx, unit, fn, flags, listeners, sess };
    };
    const acc = (sub: string, used: number, exp?: number): Record<string, unknown> => ({ id: 'g:' + sub, provider: 'google', name: 'N ' + sub, email: sub + '@example.com', token: exp === 0 ? '' : 'jwt.' + sub, exp: exp === 0 ? 0 : exp || far, used });
    const p1 = { context: 'google', accessToken: 'jwt.main' };
    // #290: assigned but unopened slots keep their account role and neutral status.
    {
        const s = scene([acc('secondary', 1)], null, Object.assign({}, p1));
        s.ctx['LM_MB_MAX_PLAYERS'] = 54;
        const assigned = new Map<number, number>([[1, 0], [2, 1], [3, 2], [4, 3], [5, 4], [6, 5], [54, 53]]);
        s.ctx['lmMbProfileIdx'] = (u: { slotId?: number } | null) => assigned.get(!u || u === s.lm ? 1 : u.slotId || 0) ?? -1;
        const view = s.fn<(i: number) => { slot: number; state: string; policy: string; unit: unknown; pending: boolean; wantId: string }>('lmMbPaccView');
        const set = s.fn<(i: number, v: unknown) => boolean>('lmMbPaccSet');
        const slots = [2, 3, 4, 5, 6, 54];
        const initial = slots.every(sl => { const v = view(sl - 1); return v.slot === sl && v.state === 'inactive' && v.policy === 'guest' && v.unit === null && !v.pending; });
        const saved = set(53, { k: 'acc', id: 'g:secondary' });
        const v54 = view(53);
        const main = view(0);
        const noUnit = Object.keys(s.units).length === 0;
        const disk = s.store['lmMbProfileAcc'] || '';
        const noOtherSlot = view(20).slot === 0;
        s.lm['serverType'] = 'expandingland';
        const native = view(53);
        check('#290 assigned inactive P2-P6/P54 account views: neutral Guest, saved secondary preference without a unit or main-login change, unassigned empty slot, native restrictions',
            initial && saved && v54.slot === 54 && v54.policy === 'acc' && v54.state === 'inactive' && v54.unit === null && !v54.pending && v54.wantId === 'g:secondary' &&
            main.slot === 1 && main.policy === 'auto' && noUnit && disk.includes('g:secondary') && noOtherSlot && native.slot === 0 && native.policy === 'guest' && native.wantId === '',
            JSON.stringify({ initial, v54, main, noUnit, noOtherSlot, native }));
    }
    /* 1: stored as a reference only, damaged entries dropped on load */
    const s1 = scene([acc('a', 1), acc('b', 2)], { v: 1, b: { '1': { k: 'acc', id: 'g:a' }, '2': { k: 'guest' }, 'x': { k: 'guest' }, '200': { k: 'guest' }, '3': { k: 'acc', id: 'zz' }, '4': { k: 'acc', id: 'g:b', token: 'jwt.b' } } }, p1);
    const get1 = s1.fn<(i: number) => { k: string; id?: string } | null>('lmMbPaccGet');
    const okLoad = JSON.stringify(get1(1)) === '{"k":"acc","id":"g:a"}' && JSON.stringify(get1(2)) === '{"k":"guest"}' && get1(3) === null && JSON.stringify(get1(4)) === '{"k":"acc","id":"g:b"}';
    s1.fn<(i: number, v: unknown) => boolean>('lmMbPaccSet')(5, { k: 'acc', id: 'g:b' });
    const storedText = s1.store['lmMbProfileAcc'] || '';
    const okStore = storedText.indexOf('jwt.') === -1 && storedText.indexOf('example.com') === -1 && /"5":\{"k":"acc","id":"g:b"\}/.test(storedText) && storedText.indexOf('"x"') === -1;
    /* 2: a replaced list keeps a binding only where the same profile stays at its place */
    const prof = (n: string) => ({ nick: n, clanTag: '', skinURL: '', color: '' });
    const gone = s1.fn<(a: unknown[], b: unknown[]) => number>('lmMbPaccRemap')([prof('A'), prof('B'), prof('C'), prof('D'), prof('E'), prof('F')], [prof('A'), prof('X'), prof('C'), prof('D')]);
    const okRemap = get1(1) === null && JSON.stringify(get1(2)) === '{"k":"guest"}' && get1(4) === null && get1(5) === null && gone === 3;
    check('#240 profile accounts: stored on this device as a reference only (no token, no e-mail), damaged entries dropped on load; a replaced profile list keeps a binding only where the same profile stays at its place',
        okLoad && okStore && okRemap, JSON.stringify({ okLoad, okStore, okRemap, gone, storedText }));
    /* 3: the login of a unit by its profile's binding */
    const s3 = scene([acc('a', 1), acc('b', 2), acc('main', 3), acc('old', 4, Date.now() - 1000)], { v: 1, b: { '2': { k: 'acc', id: 'g:b' }, '3': { k: 'guest' }, '4': { k: 'acc', id: 'g:main' }, '5': { k: 'acc', id: 'g:gone' }, '6': { k: 'acc', id: 'g:old' } } }, p1);
    const login = s3.fn<(u: PaccUnit) => boolean>('lmMbPaccLogin');
    const pick = s3.fn<(u: PaccUnit) => { id: string } | null>('lmMbAccPick');
    const auto = s3.unit(2, 1);
    const autoPick = pick(auto), autoDecides = login(auto);
    const given = s3.unit(3, 2), gDec = login(given);
    const guest = s3.unit(4, 3), guestDec = login(guest);
    const mainU = s3.unit(5, 4), mainDec = login(mainU);
    const missU = s3.unit(6, 5), missDec = login(missU);
    const oldU = s3.unit(6, 6);
    const oldDec = login(oldU);
    const okLogin = autoDecides === true && auto.sent.length === 0 && auto.spawned.join() === 'hello' && !!autoPick && autoPick.id === 'g:a' &&
        gDec && given.sent.join() === 'jwt.b' && given.spawned.length === 0 &&
        guestDec && guest.sent.length === 0 && guest.spawned.join() === 'hello' &&
        mainDec && mainU.sent.length === 0 && mainU.spawned.length === 0 && mainU._lmPaccHold === 1 &&
        missDec && missU.sent.length === 0 && missU.spawned.length === 0 && missU._lmPaccHold === 1 &&
        oldDec && oldU.sent.length === 0 && oldU.spawned.length === 0 && oldU._lmPaccHold === 1 && s3.toasts.length === 3 &&
        s3.toasts.every((t) => /game2\.pacc\.held/.test(t)) &&
        /inUse/.test(s3.toasts[0] || '') && /missing/.test(s3.toasts[1] || '') && /reauth/.test(s3.toasts[2] || '');
    /* an Automatic player never takes an account given to another profile: with only g:b free it plays without */
    const s3b = scene([acc('b', 2)], { v: 1, b: { '2': { k: 'acc', id: 'g:b' } } }, p1);
    const autoB = s3b.unit(2, 1), autoNone = s3b.fn<(u: PaccUnit) => unknown>('lmMbAccPick')(autoB) === null;
    const ownB = s3b.unit(3, 2), ownPick = s3b.fn<(u: PaccUnit) => { id: string } | null>('lmMbAccPick')(ownB);
    check('Profile accounts (#290): Auto spawns as Guest, occupied explicit accounts hold with inUse notice without silent Guest substitution, missing/expired hold cleanly, and legacy selection respects bindings',
        okLogin && autoNone && !!ownPick && ownPick.id === 'g:b', JSON.stringify({ okLogin, autoPick, given: given.sent, guest: guest.spawned, main: mainU.sent, hold: mainU._lmPaccHold, toasts: s3.toasts, autoNone, ownPick }));
    // An earlier enabled profile wins even if its socket's hello arrives later.
    {
        const s = scene([acc('a', 1), acc('b', 2)], { v: 1, b: { '1': { k: 'acc', id: 'g:a' }, '2': { k: 'acc', id: 'g:a' }, '3': { k: 'acc', id: 'g:b' }, '4': { k: 'acc', id: 'g:a' } } }, { context: '', accessToken: null });
        const decide = s.fn<(u: PaccUnit) => boolean>('lmMbPaccLogin');
        const early = s.unit(2, 1), late = s.unit(3, 2), different = s.unit(4, 3);
        decide(late);
        decide(early);
        decide(different);
        const firstOK = late.spawned.length === 0 && late._lmPaccHold === 1 && late.sent.length === 0 && early.sent.join() === 'jwt.a' && different.sent.join() === 'jwt.b';
        const binding = s.fn<(i: number) => unknown>('lmMbPaccGet');
        const lateView = s.fn<(i: number) => { state: string; held?: string; wantId: string }>('lmMbPaccView')(2);
        const kept = JSON.stringify(binding(2)) === '{"k":"acc","id":"g:a"}' && lateView.state === 'held' && lateView.held === 'inUse';
        early.closedByUser = true;
        late.connectionGeneration++;
        late.spawned = [];
        decide(late);
        const nextOK = late.sent.join() === 'jwt.a' && late.spawned.length === 0 && late._lmPaccHold === -1;
        check('Profile login queue (#290): earlier enabled unit wins reversed hello order, later occupied account holds without silent Guest substitution and preserves binding until freed on next login', firstOK && kept && nextOK, JSON.stringify({ firstOK, kept, nextOK, lateView }));
        const auto = s.unit(5, 5);
        decide(auto);
        check('Profile login queue: Auto with no main login does not choose an unrelated bank account', auto.sent.length === 0 && auto.spawned.join() === 'hello');
    }
    {
        const s = scene([acc('main', 1), acc('other', 2)], { v: 1, b: { '0': { k: 'acc', id: 'g:other' } } }, Object.assign({}, p1));
        s.lm['loginConfirmed'] = true;
        const view = s.fn<(i: number) => { policy: string; state: string; pending: boolean; acc: { id: string } | null; wantId: string }>('lmMbPaccView');
        const mainSet = s.fn<(m: 'auto' | 'guest') => boolean>('lmMbPaccMainSet');
        const retainedOnP1 = view(0);
        mainSet('guest');
        const p1Guest = view(0);
        mainSet('auto');
        // Provider choice changes before a new socket exists: the old account is still live, and the next login preference must not be presented as confirmed.
        (s.ctx['master'] as Record<string, unknown>)['accessToken'] = 'jwt.other';
        const changed = view(0);
        const account = s.fn<(id: string) => unknown>('lmMbAccById');
        const owner = s.fn<(a: unknown) => string>('lmMbAccUser');
        const held = owner(account('g:main')) === 'P1' && owner(account('g:other')) === 'P1';
        s.lm['_connectSeq'] = 2; s.lm['loginConfirmed'] = false; s.lm['accessTokenSent'] = false;
        const released = owner(account('g:main')) === '' && view(0).state === 'inactive';
        check('Profile login view (#290): P1 keeps main Automatic/Guest independent of retained secondary profile preference; mutable master choice cannot rename a live P1 account',
            retainedOnP1.policy === 'auto' && retainedOnP1.state === 'signedIn' && retainedOnP1.acc?.id === 'g:main' && !retainedOnP1.pending && retainedOnP1.wantId === 'g:other' &&
            p1Guest.policy === 'guest' && p1Guest.pending && changed.acc?.id === 'g:main' && changed.pending && held && released,
            JSON.stringify({ retainedOnP1, p1Guest, changed, held, released }));
        s.lm['loginConfirmed'] = true;
        const unknown = view(0);
        check('Profile login view: a confirmation without matching send provenance never names the new master account', unknown.state === 'signedIn' && unknown.acc === null && unknown.pending);
    }
    {
        const s = scene([acc('a', 1)], { v: 1, b: { '1': { k: 'acc', id: 'g:a' } } }, { context: '', accessToken: null });
        const u = s.unit(2, 1);
        s.fn<(u: PaccUnit) => boolean>('lmMbPaccLogin')(u);
        u.ready = true;
        const allowed = s.fn<(p: string, t: string) => boolean>('lmMbAccMainAllowed');
        const owner = s.fn<(id: string) => string>('lmMbAccSecondaryUser');
        const reserved = !allowed('google', 'jwt.a');
        const removed: string[] = [];
        (s.ctx['window'] as Record<string, unknown>)['lmMbPaccMainRemoved'] = (id: string) => { removed.push(id); };
        s.fn<(id: string) => void>('lmMbAccRemove')('g:a');
        s.fn<(id: string) => void>('lmMbAccRemove')('g:missing');
        check('Profile login queue: explicit removal notifies the main Auto owner once, nonexistent account does not', removed.join() === 'g:a');
        const removedStillOwned = owner('g:a') === 'P2' && !allowed('google', 'jwt.a');
        s.fn<(p: string, t: string) => unknown>('lmMbAccSave')('google', 'jwt.a');
        const readdedStillOwned = owner('g:a') === 'P2';
        u.closedByUser = true;
        const released = allowed('google', 'jwt.a');
        check('Profile login queue: main login cannot steal a secondary account even after bank removal/re-add; closing its owner releases it', reserved && removedStillOwned && readdedStillOwned && released && u.sent.join() === 'jwt.a', JSON.stringify({ reserved, removedStillOwned, readdedStillOwned, released }));
    }
    /* 4: a full bank (24) keeps the accounts given to a profile when a new one is saved */
    const full = Array.from({ length: 24 }, (_x, i) => acc('k' + i, i + 1));
    const s4 = scene(full, { v: 1, b: { '7': { k: 'acc', id: 'g:k0' } } }, { context: '' });
    s4.fn<(p: string, t: string) => unknown>('lmMbAccSave')('google', 'jwt.new');
    const ids4 = (JSON.parse(s4.store['lmMbAccounts'] || '[]') as Array<{ id: string }>).map((a) => a.id);
    const okFull = ids4.length === 24 && ids4.indexOf('g:k0') !== -1 && ids4.indexOf('g:k1') === -1 && ids4.indexOf('g:new') !== -1;
    check('#240 profile accounts: a full account list (24) drops the account used longest ago that no profile is given, never a given one', okFull, JSON.stringify(ids4));
    /* 5: the view: green only for a login the server confirmed */
    const s5 = scene([acc('a', 1), acc('b', 2), acc('old', 3, 0)], { v: 1, b: { '2': { k: 'acc', id: 'g:b' }, '3': { k: 'acc', id: 'g:old' }, '4': { k: 'guest' } } }, p1);
    const view = s5.fn<(i: number) => { state: string; slot: number; provider: string; pending: boolean; policy: string }>('lmMbPaccView');
    const v1a = view(0).state;
    s5.lm['loginConfirmed'] = true;
    const v1b = view(0);
    const vIdle = view(2), vOld = view(3), vGuest = view(4);
    const u2 = s5.unit(2, 2);
    s5.fn<(u: PaccUnit) => boolean>('lmMbPaccLogin')(u2);
    const vConn = view(2).state;
    u2.ready = true;
    const vOk = view(2);
    const okView = v1a === 'inactive' && v1b.state === 'signedIn' && v1b.slot === 1 && v1b.provider === 'google' &&
        vIdle.state === 'inactive' && vIdle.slot === 0 && vOld.state === 'reauth' && vGuest.state === 'guest' &&
        vConn === 'connecting' && vOk.state === 'signedIn' && vOk.slot === 2 && vOk.pending === false;
    /* Streamer Mode: only the provider is named */
    (s5.ctx as Record<string, unknown>)['LM'] = { ui: { streamer: { isActive: () => true } } };
    const masked = s5.fn<(a: unknown, p: string) => string>('lmMbPaccName')({ name: 'Real Name' }, 'google');
    check('#240 profile accounts: the badge\'s view is signed in only for a login the game server confirmed (P1 loginConfirmed on its open socket, a unit _lmAccountReady); a saved token alone is not playing; an expired account without a refresh needs a sign-in; Streamer Mode names only the provider',
        okView && masked.indexOf('Real Name') === -1, JSON.stringify({ v1a, v1b, vIdle, vOld, vGuest, vConn, vOk, masked }));

    /* #240 review 7686358374 (PACC-R01..R05): synthetic accounts and tokens only, no provider, no request */
    type PaccView = { state: string; slot: number; provider: string; pending: boolean; policy: string; acc: { id: string } | null; want: { id: string } | null; wantId: string; wantProvider: string; held: string };
    type Fn<A extends unknown[], R> = (...a: A) => R;
    /* R01: the account chosen and the account that plays are apart */
    const s6 = scene([acc('a', 1), acc('b', 2), acc('c', 3)], { v: 1, b: { '0': { k: 'acc', id: 'g:b' }, '2': { k: 'acc', id: 'g:b' }, '3': { k: 'guest' } } }, Object.assign({}, p1));
    const view6 = s6.fn<Fn<[number], PaccView>>('lmMbPaccView');
    const byId6 = s6.fn<Fn<[string], unknown>>('lmMbAccById');
    const send6 = s6.fn<Fn<[PaccUnit, unknown], boolean>>('lmMbAccSend');
    /* P2 (profile 2) signed in with g:a before g:b was chosen for its profile; P3 (profile 3, Guest chosen) with g:c */
    const u6 = s6.unit(2, 2), g6 = s6.unit(3, 3);
    send6(u6, byId6('g:a')); u6.ready = true;
    send6(g6, byId6('g:c')); g6.ready = true;
    s6.lm['loginConfirmed'] = true;
    const vMis = view6(2), vGp = view6(3), vP1 = view6(0);
    s6.fn<Fn<[number, unknown], boolean>>('lmMbPaccSet')(2, { k: 'acc', id: 'g:a' });
    const vMatch = view6(2);
    const okR01 = vMis.state === 'signedIn' && vMis.pending && !!vMis.acc && vMis.acc.id === 'g:a' && !!vMis.want && vMis.want.id === 'g:b' && vMis.wantId === 'g:b' && vMis.wantProvider === 'google' &&
        vGp.pending && vGp.policy === 'guest' && !!vGp.acc && vGp.acc.id === 'g:c' &&
        vP1.slot === 1 && vP1.acc === null && !!vP1.want && vP1.want.id === 'g:b' && vP1.provider === 'google' &&
        vMatch.pending === false && !!vMatch.acc && vMatch.acc.id === 'g:a' &&
        /* nothing sent or asked by the view or the choice; P1's login untouched */
        u6.sent.length === 1 && g6.sent.length === 1 && u6.resumed === 0 && (s6.ctx['master'] as Record<string, unknown>)['accessToken'] === 'jwt.main' && s6.toasts.length === 0;
    check('#240 review PACC-R01: the view keeps the account chosen (want) apart from the account that plays (acc): a choice made during a confirmed life is pending and never named as the playing account (wallet beside its own account only); a Guest choice over a signed-in player is pending; P1 keeps its main login (acc none, its provider); a matching choice is not pending; no request, no identity write',
        okR01, JSON.stringify({ vMis, vGp, vP1, vMatch, sent: [u6.sent, g6.sent], toasts: s6.toasts }));

    /* R02: an account chosen that cannot be used holds its player (no guest, no spawn, no token) until the user chooses */
    const s7 = scene([acc('a', 1), acc('main', 2), acc('old', 3, Date.now() - 1000)], { v: 1, b: { '2': { k: 'acc', id: 'g:gone' }, '3': { k: 'acc', id: 'g:old' }, '4': { k: 'acc', id: 'g:a' }, '5': { k: 'guest' } } }, Object.assign({}, p1));
    const login7 = s7.fn<Fn<[PaccUnit, boolean?], boolean>>('lmMbPaccLogin');
    const h1 = s7.unit(2, 2), h2 = s7.unit(3, 3), h3 = s7.unit(4, 4), gs = s7.unit(5, 5);
    const d1 = login7(h1), d1b = login7(h1);
    h1.connectionGeneration = 2;
    const d1c = login7(h1);
    login7(h2);
    login7(h3, true);
    login7(gs, true);
    const v7 = s7.fn<Fn<[number], PaccView>>('lmMbPaccView')(2);
    const toasts7 = s7.toasts.slice();
    const okHold = d1 && d1b && d1c && h1.sent.length === 0 && h1.spawned.length === 0 && h1._lmPaccHold === 2 &&
        h2.sent.length === 0 && h2.spawned.length === 0 && h2._lmPaccHold === 1 &&
        h3.sent.length === 0 && h3.spawned.length === 0 && h3._lmPaccHold === 1 &&
        gs.spawned.join() === 'hello' && gs.sent.length === 0 &&
        toasts7.length === 3 && toasts7.every((t) => /game2\.pacc\.held/.test(t)) && /missing/.test(toasts7[0] || '') && /reauth/.test(toasts7[1] || '') && /reauth/.test(toasts7[2] || '') &&
        v7.state === 'held' && v7.held === 'missing' && v7.pending === false;
    /* the user's choice for profile 2 (Automatic) resumes P2 only; the others stay held */
    s7.fn<Fn<[number, unknown], boolean>>('lmMbPaccSet')(2, null);
    const okResume = h1.resumed === 1 && h1._lmPaccHold === -1 && h2.resumed === 0 && h3.resumed === 0 && h2._lmPaccHold === 1;
    /* R05: "Sign in again" for profile 3 (g:old) answered by the provider with g:a: said, profile 3 keeps g:old; P4 (given g:a) decides again */
    const req = { unit: null, id: 99, provider: 'google', purpose: 'save', want: 'g:old' };
    s7.ctx['_lmMbAccReq'] = req;
    (s7.ctx['master'] as Record<string, unknown>)['accessTokenGPlus'] = 'jwt.a';
    const answered = s7.fn<Fn<[unknown], boolean>>('lmMbAccAddDone')(req);
    const kept = JSON.stringify(s7.fn<Fn<[number], unknown>>('lmMbPaccGet')(3));
    const okReauth = answered && /game2\.pacc\.reauthOther/.test(s7.toasts[3] || '') && !/game2\.mbAcc\.saved/.test(s7.toasts[3] || '') && kept === '{"k":"acc","id":"g:old"}' &&
        h2.resumed === 0 && h2._lmPaccHold === 1 && h3.resumed === 1;
    check('#240 review PACC-R02/R05: an account given that is missing, signed out or refused by the server holds its player connected and unspawned (no guest, no token; a repeated hello or a reconnect says it once), Guest plays as one; only the user\'s choice for that profile resumes it; a sign-in again answered with another account is said as such, the profile keeps its own account, and only the player given the account signed in decides again',
        okHold && okResume && okReauth, JSON.stringify({ okHold, okResume, okReauth, toasts: s7.toasts, h1: [h1._lmPaccHold, h1.resumed], h2: [h2._lmPaccHold, h2.resumed], h3: [h3._lmPaccHold, h3.resumed], v7, kept }));

    const oldToastCount = s7.toasts.length;
    let choicesOpened = 0;
    const reqChoice = { ...req, id: 100, onChoice: () => { choicesOpened++; return true; } };
    s7.ctx['_lmMbAccReq'] = reqChoice;
    const acceptedChoice = s7.fn<Fn<[unknown], boolean>>('lmMbAccAddDone')(reqChoice);
    check('#290 wrong-account provider completion offers the existing menu without a misleading toast or rebinding',
        acceptedChoice && choicesOpened === 1 && s7.toasts.length === oldToastCount && JSON.stringify(s7.fn<Fn<[number], unknown>>('lmMbPaccGet')(3)) === kept);

    /* R02: the unit's own spawn gate (spect/unit-spawn.js, the real methods): no spawn of any kind and no respawn while held on this socket */
    const gateSrc = ['_lmSpawnOk(kind) {', '_lmLoginWaits() {'].map((m) => block(sp, '    ' + m));
    let okGate = false, gateInfo = '';
    if (gateSrc.some((m) => !m)) gateInfo = 'methods not found';
    else {
        const gc: Record<string, unknown> = { window: { MultiPending: null } };
        vm.createContext(gc);
        const G = vm.runInContext('(class { ' + gateSrc.join('\n') + ' _lmSpawnReady() { return true; } _lmPendBound() { return false; } })', gc) as new () => Record<string, unknown>;
        const g = Object.assign(new G(), { connectionGeneration: 3, closedByUser: false, _lmPaccHold: 3 }) as unknown as Record<string, unknown> & { _lmSpawnOk(k: string): boolean; _lmLoginWaits(): boolean };
        const heldNow = ['hello', 'login', 'auto', 'manual'].map((k) => g._lmSpawnOk(k)).join() + '/' + g._lmLoginWaits();
        g['_lmPaccHold'] = 2;
        const oldSock = ['hello', 'manual'].map((k) => g._lmSpawnOk(k)).join() + '/' + g._lmLoginWaits();
        okGate = heldNow === 'false,false,false,false/true' && oldSock === 'true,true/false';
        gateInfo = heldNow + ' ' + oldSock;
    }
    check('#240 review PACC-R02: a unit held for its profile\'s account sends no spawn (hello, login answer, auto or manual) and its respawn waits (_lmLoginWaits) on that socket only; a hold of an older socket blocks nothing', okGate, gateInfo);

    /* R03: identity and persistence of the bindings */
    const list10 = Array.from({ length: 10 }, (_x, i) => prof('P' + i));
    const copy10 = (): Array<Record<string, string>> => list10.map((p) => Object.assign({}, p));
    const b8 = { v: 1, b: { '0': { k: 'acc', id: 'g:a' }, '1': { k: 'guest' }, '12': { k: 'acc', id: 'g:a' } } };
    type Remap = Fn<[unknown[], unknown[], boolean?, boolean?], number>;
    /* an identical-looking import or pull: no visible binding kept; the hidden one only while the hidden list is the same */
    const s8a = scene([acc('a', 1)], b8, Object.assign({}, p1));
    const goneA = s8a.fn<Remap>('lmMbPaccRemap')(list10, copy10(), true, true);
    const getA = s8a.fn<Fn<[number], unknown>>('lmMbPaccGet');
    const okForeign = goneA === 2 && getA(0) === null && getA(1) === null && JSON.stringify(getA(12)) === '{"k":"acc","id":"g:a"}';
    /* this device's own rewrite keeps the same-looking places; a changed hidden list drops the hidden one */
    const s8b = scene([acc('a', 1)], b8, Object.assign({}, p1));
    const goneB = s8b.fn<Remap>('lmMbPaccRemap')(list10, copy10(), false, false);
    const getB8 = s8b.fn<Fn<[number], unknown>>('lmMbPaccGet');
    const okOwn = goneB === 1 && getB8(0) !== null && getB8(1) !== null && getB8(12) === null;
    /* a refused write leaves no stale binding on disk (removed, said); a reload reattaches nothing */
    const s8c = scene([acc('a', 1)], b8, Object.assign({}, p1));
    s8c.flags.set = true;
    /* the hidden binding stays, so the rest must be written: refused */
    s8c.fn<Remap>('lmMbPaccRemap')(list10, copy10(), true, true);
    const okReset = !('lmMbProfileAcc' in s8c.store) && /game2\.pacc\.remapReset/.test(s8c.toasts.join()) && s8c.fn<Fn<[number], unknown>>('lmMbPaccGet')(12) === null;
    const s8d = scene([acc('a', 1)], b8, Object.assign({}, p1));
    s8d.flags.set = true; s8d.flags.remove = true;
    s8d.fn<Remap>('lmMbPaccRemap')(list10, copy10(), true, true);
    const okFailTold = /game2\.pacc\.remapFailed/.test(s8d.toasts.join());
    const s8r = scene([acc('a', 1)], JSON.parse(s8a.store['lmMbProfileAcc'] || 'null') as Record<string, unknown>, Object.assign({}, p1));
    const okReload = s8r.fn<Fn<[number], unknown>>('lmMbPaccGet')(0) === null && s8r.fn<Fn<[number], unknown>>('lmMbPaccGet')(12) !== null;
    /* an unreadable store and a newer version: read as none, never written over */
    const s8e = scene([acc('a', 1)], b8, Object.assign({}, p1));
    s8e.flags.get = true;
    const eSet = s8e.fn<Fn<[number, unknown], boolean>>('lmMbPaccSet')(3, { k: 'guest' });
    const eGone = s8e.fn<Remap>('lmMbPaccRemap')(list10, copy10(), true, false);
    s8e.flags.get = false;
    const okUnreadable = eSet === false && eGone === 0 && s8e.store['lmMbProfileAcc'] === JSON.stringify(b8) && /game2\.pacc\.readOnly/.test(s8e.toasts.join());
    const newer = { v: 2, b: { '0': { k: 'acc', id: 'g:a' } }, x: 1 };
    const s8f = scene([acc('a', 1)], newer, Object.assign({}, p1));
    const fGet = s8f.fn<Fn<[number], unknown>>('lmMbPaccGet')(0);
    const fSet = s8f.fn<Fn<[number, unknown], boolean>>('lmMbPaccSet')(3, { k: 'guest' });
    const okNewer = fGet === null && fSet === false && s8f.store['lmMbProfileAcc'] === JSON.stringify(newer);
    check('#240 review PACC-R03: an identical-looking import or cloud pull keeps no visible binding (the hidden one only while the hidden profiles are unchanged), this device\'s own rewrite keeps same-looking places; a refused write removes the key (said) or says to check after a reload, and a reload reattaches nothing; an unreadable store or a newer version is read as none and never written over',
        okForeign && okOwn && okReset && okFailTold && okReload && okUnreadable && okNewer,
        JSON.stringify({ okForeign, goneA, okOwn, goneB, okReset, okFailTold, okReload, okUnreadable, eSet, eGone, okNewer, fSet }));

    /* #240 review PACC-R08: a replacement the storage cannot record never reattaches the old bindings: not by a
     * fresh read, not by a reload in this tab; nothing unreadable is written over; the next choice of this page
     * replaces them (and ends the detachment) */
    {
        type GetF = Fn<[number, boolean?], unknown>;
        /* write and removal refused: dropped in memory, a fresh read and a reload (same tab) keep none */
        const r1 = scene([acc('a', 1)], b8, Object.assign({}, p1));
        r1.fn<GetF>('lmMbPaccGet')(0);
        r1.flags.set = true; r1.flags.remove = true;
        r1.fn<Remap>('lmMbPaccRemap')(list10, copy10(), true, false);
        r1.flags.set = false; r1.flags.remove = false;
        const g1 = r1.fn<GetF>('lmMbPaccGet');
        const memNone = g1(0) === null && g1(12) === null, freshNone = g1(0, true) === null && g1(12, true) === null;
        const stillOnDisk = r1.store['lmMbProfileAcc'] === JSON.stringify(b8);
        const re1 = scene([acc('a', 1)], null, Object.assign({}, p1), r1.sess, r1.store);
        const reloadNone = re1.fn<GetF>('lmMbPaccGet')(0) === null && re1.fn<GetF>('lmMbPaccGet')(12) === null;
        /* the user's next choice replaces the stale record and ends the mark */
        const chose = re1.fn<Fn<[number, unknown], boolean>>('lmMbPaccSet')(3, { k: 'guest' });
        const afterChoice = re1.store['lmMbProfileAcc'] === JSON.stringify({ v: 1, b: { '3': { k: 'guest' } } }) && !('lmMbProfileAccStale' in re1.sess);
        const re1b = scene([acc('a', 1)], null, Object.assign({}, p1), re1.sess, re1.store);
        const reloadKept = JSON.stringify(re1b.fn<GetF>('lmMbPaccGet')(3)) === JSON.stringify({ k: 'guest' });
        /* read refused during the replacement, a binding cached before: dropped in memory too, the store not written */
        const r2 = scene([acc('a', 1)], b8, Object.assign({}, p1));
        const g2 = r2.fn<GetF>('lmMbPaccGet');
        const cachedBefore = g2(0) !== null;
        r2.flags.get = true;
        r2.fn<Remap>('lmMbPaccRemap')(list10, copy10(), true, false);
        const memNone2 = g2(0) === null && g2(12) === null;
        r2.flags.get = false;
        const freshNone2 = g2(0, true) === null && r2.store['lmMbProfileAcc'] === JSON.stringify(b8);
        const re2 = scene([acc('a', 1)], null, Object.assign({}, p1), r2.sess, r2.store);
        const reloadNone2 = re2.fn<GetF>('lmMbPaccGet')(0) === null;
        /* a newer version is never written over nor marked: read as none, as before */
        const newer3 = { v: 2, b: { '0': { k: 'acc', id: 'g:a' } } };
        const r3 = scene([acc('a', 1)], newer3, Object.assign({}, p1));
        r3.fn<Remap>('lmMbPaccRemap')(list10, copy10(), true, false);
        const newerKept = r3.store['lmMbProfileAcc'] === JSON.stringify(newer3) && !('lmMbProfileAccStale' in r3.sess);
        check('#240 review PACC-R08: write and removal refused, or the read refused, during a replacement: the old bindings are dropped in memory, a fresh read and a reload in this tab reattach none, the unreadable record is not written over; the user\'s next choice replaces it; a newer version is untouched',
            memNone && freshNone && stillOnDisk && reloadNone && chose && afterChoice && reloadKept && cachedBefore && memNone2 && freshNone2 && reloadNone2 && newerKept,
            JSON.stringify({ memNone, freshNone, stillOnDisk, reloadNone, chose, afterChoice, reloadKept, cachedBefore, memNone2, freshNone2, reloadNone2, newerKept, sess: r1.sess, toasts: r1.toasts }));

        /* #240 review 7701312596 PACC-R08 residual: a whole foreign list (an import, a cloud pull) changes the stored
         * bindings in the writer's own transaction before the list is stored (lmMbPaccForeignText): the step to
         * store, refused when unreadable, none for a newer version or nothing stored; a new tab (same disk, empty
         * session storage) and a denied session storage then find no old binding with the new list */
        type Step = { key?: string; prev?: string; next?: string | null } | null;
        type ForeignF = Fn<[number, number, boolean], Step>;
        const f1 = scene([acc('a', 1)], b8, Object.assign({}, p1));
        const keepHidden = f1.fn<ForeignF>('lmMbPaccForeignText')(10, 10, true);
        const guestRecord = { v: 1, p1: 'guest', b: b8.b };
        const fg = scene([acc('a', 1)], guestRecord, Object.assign({}, p1));
        const guestImport = fg.fn<ForeignF>('lmMbPaccForeignText')(10, 0, false);
        const guestKeep = fg.fn<ForeignF>('lmMbPaccForeignText')(10, 10, true);
        check('#290 R2-03: foreign profile replacement discards old visible bindings but preserves independent P1 Guest mode',
            !!guestImport && !!guestImport.next && JSON.parse(guestImport.next).p1 === 'guest' &&
            Object.keys(JSON.parse(guestImport.next).b).length === 0 && !!guestKeep && !!guestKeep.next &&
            JSON.parse(guestKeep.next).p1 === 'guest' && !!JSON.parse(guestKeep.next).b['12'] &&
            fg.store['lmMbProfileAcc'] === JSON.stringify(guestRecord));
        const gm = fg.fn<Fn<[], string>>('lmMbPaccMainMode');
        const gs = fg.fn<Fn<['auto' | 'guest'], boolean>>('lmMbPaccMainSet');
        fg.flags.set = true;
        const failedSet = !gs('auto') && gm() === 'guest' && fg.store['lmMbProfileAcc'] === JSON.stringify(guestRecord);
        const onlyGuest = scene([], { v: 1, p1: 'guest', b: {} }, Object.assign({}, p1));
        onlyGuest.flags.remove = true;
        const failedRemove = !onlyGuest.fn<Fn<['auto' | 'guest'], boolean>>('lmMbPaccMainSet')('auto') &&
            onlyGuest.fn<Fn<[], string>>('lmMbPaccMainMode')() === 'guest';
        const noGuest = scene([], null, Object.assign({}, p1));
        noGuest.flags.set = true;
        const failedGuest = !noGuest.fn<Fn<['auto' | 'guest'], boolean>>('lmMbPaccMainSet')('guest') &&
            noGuest.fn<Fn<[], string>>('lmMbPaccMainMode')() === 'auto';
        check('#290 R2-04: failed setItem/removeItem rolls back P1 choice rather than applying or reporting it as saved',
            failedSet && failedRemove && failedGuest);
        const remapGuest = scene([acc('a', 1)], guestRecord, Object.assign({}, p1));
        const rs = remapGuest.ctx['localStorage'] as { setItem(k: string, v: string): void };
        const realSet = rs.setItem.bind(rs);
        let writeAttempts = 0;
        rs.setItem = (k, v) => {
            if (k === 'lmMbProfileAcc' && ++writeAttempts === 1) throw new Error('quota');
            realSet(k, v);
        };
        remapGuest.fn<Remap>('lmMbPaccRemap')(list10, copy10(), true, false);
        const compactGuest = JSON.parse(remapGuest.store['lmMbProfileAcc'] || '{}');
        const restoredGuest = scene([], null, Object.assign({}, p1), {}, remapGuest.store);
        check('#290 R3-03: exceptional remap drops stale bindings and persists compact Guest preference when storage recovers',
            writeAttempts === 2 && compactGuest.p1 === 'guest' && Object.keys(compactGuest.b || {}).length === 0 &&
            restoredGuest.fn<Fn<[], string>>('lmMbPaccMainMode')() === 'guest');
        const reserved = scene([acc('a', 1)], { v: 1, p1: 'guest', b: {} }, {});
        reserved.ctx['lmMbPaccMainSavedId'] = () => 'g:a';
        const ra = reserved.fn<Fn<[string], unknown>>('lmMbAccById')('g:a');
        const ru = reserved.fn<Fn<[unknown], string>>('lmMbAccUser');
        const reservedWhileGuest = ru(ra) === 'P1';
        reserved.ctx['lmMbPaccMainSavedId'] = () => '';
        check('#290: a known saved main identity remains reserved during Guest; releasing main preference makes it available',
            reservedWhileGuest && ru(ra) === '');
        const dropAll = f1.fn<ForeignF>('lmMbPaccForeignText')(10, 0, false);
        const okStep = !!keepHidden && keepHidden.key === 'lmMbProfileAcc' && keepHidden.prev === JSON.stringify(b8) && keepHidden.next === JSON.stringify({ v: 1, b: { '12': { k: 'acc', id: 'g:a' } } }) &&
            !!dropAll && dropAll.key === 'lmMbProfileAcc' && dropAll.next === null && f1.store['lmMbProfileAcc'] === JSON.stringify(b8);
        f1.flags.get = true;
        const unreadable = f1.fn<ForeignF>('lmMbPaccForeignText')(10, 10, true);
        f1.flags.get = false;
        const fNewer = scene([acc('a', 1)], { v: 2, b: { '0': { k: 'guest' } } }, Object.assign({}, p1)).fn<ForeignF>('lmMbPaccForeignText')(10, 10, false);
        const fNone = scene([acc('a', 1)], null, Object.assign({}, p1)).fn<ForeignF>('lmMbPaccForeignText')(10, 10, false);
        /* the writer applied the step (removed) and stored the list: a new tab and a tab without session storage read none */
        const f2 = scene([acc('a', 1)], b8, Object.assign({}, p1));
        delete f2.store['lmMbProfileAcc'];
        const newTab = scene([acc('a', 1)], null, Object.assign({}, p1), {}, f2.store);
        const newTabNone = newTab.fn<GetF>('lmMbPaccGet')(0) === null && newTab.fn<GetF>('lmMbPaccGet')(1) === null && newTab.fn<GetF>('lmMbPaccGet')(12) === null;
        /* a tab already detached from the stale record: that record is removed whole (it names an older list) */
        const f3 = scene([acc('a', 1)], b8, Object.assign({}, p1));
        f3.fn<GetF>('lmMbPaccGet')(0);
        f3.flags.set = true; f3.flags.remove = true;
        f3.fn<Remap>('lmMbPaccRemap')(list10, copy10(), true, false);
        f3.flags.set = false; f3.flags.remove = false;
        const staleStep = f3.fn<ForeignF>('lmMbPaccForeignText')(10, 10, true);
        const okStale = !!staleStep && staleStep.key === 'lmMbProfileAcc' && staleStep.next === null;
        check('#240 review 7701312596 PACC-R08: before a foreign list is stored, the stored bindings get the step the writer stores in its own transaction (the hidden place only while the hidden profiles and the count stay; a record this tab detached from removed whole); an unreadable store refuses the replacement; a newer version or nothing stored is left alone; a new tab with an empty session storage then reads no old binding',
            okStep && unreadable === null && !!fNewer && fNewer.key === undefined && !!fNone && fNone.key === undefined && newTabNone && okStale,
            JSON.stringify({ okStep, keepHidden, dropAll, unreadable, fNewer, fNone, newTabNone, staleStep }));

        /* #240 review 7701312596 PACC-R11: the version guard holds in a detached tab and after a detached reload: a newer
         * record written meanwhile (or found at the reload) is never written over; a record another tab changed is read
         * (its choices kept, the detachment over), never replaced by this tab's */
        const detach = () => {
            const d = scene([acc('a', 1)], b8, Object.assign({}, p1));
            d.fn<GetF>('lmMbPaccGet')(0);
            d.flags.set = true; d.flags.remove = true;
            d.fn<Remap>('lmMbPaccRemap')(list10, copy10(), true, false);
            d.flags.set = false; d.flags.remove = false;
            return d;
        };
        const newer11 = { v: 2, b: { '0': { k: 'acc', id: 'g:a' } }, z: 1 };
        const d1 = detach();
        d1.store['lmMbProfileAcc'] = JSON.stringify(newer11);
        const d1Set = d1.fn<Fn<[number, unknown], boolean>>('lmMbPaccSet')(3, { k: 'guest' });
        const okDetachedNewer = d1Set === false && d1.store['lmMbProfileAcc'] === JSON.stringify(newer11) && d1.fn<GetF>('lmMbPaccGet')(0, true) === null;
        const d2 = detach();
        d2.store['lmMbProfileAcc'] = JSON.stringify(newer11);
        const d2r = scene([acc('a', 1)], null, Object.assign({}, p1), d2.sess, d2.store);
        const d2Set = d2r.fn<Fn<[number, unknown], boolean>>('lmMbPaccSet')(3, { k: 'guest' });
        const okReloadNewer = d2Set === false && d2r.store['lmMbProfileAcc'] === JSON.stringify(newer11);
        /* an earlier page's mark ('1': whatever is stored) with a newer record */
        const d3r = scene([acc('a', 1)], newer11, Object.assign({}, p1), { lmMbProfileAccStale: '1' });
        const d3Set = d3r.fn<Fn<[number, unknown], boolean>>('lmMbPaccSet')(3, { k: 'guest' });
        const okLegacyNewer = d3Set === false && d3r.store['lmMbProfileAcc'] === JSON.stringify(newer11);
        /* another tab's v1 record: read and kept under this tab's choice, in the tab and after a reload */
        const other = { v: 1, b: { '5': { k: 'acc', id: 'g:a' } } };
        const d4 = detach();
        d4.store['lmMbProfileAcc'] = JSON.stringify(other);
        const d4Read = JSON.stringify(d4.fn<GetF>('lmMbPaccGet')(5, true)) === '{"k":"acc","id":"g:a"}';
        d4.fn<Fn<[number, unknown], boolean>>('lmMbPaccSet')(3, { k: 'guest' });
        const okOtherTab = d4Read && d4.store['lmMbProfileAcc'] === JSON.stringify({ v: 1, b: { '3': { k: 'guest' }, '5': { k: 'acc', id: 'g:a' } } }) && !('lmMbProfileAccStale' in d4.sess);
        const d5 = detach();
        d5.store['lmMbProfileAcc'] = JSON.stringify(other);
        const d5r = scene([acc('a', 1)], null, Object.assign({}, p1), d5.sess, d5.store);
        d5r.fn<Fn<[number, unknown], boolean>>('lmMbPaccSet')(3, { k: 'guest' });
        const okOtherReload = d5r.store['lmMbProfileAcc'] === JSON.stringify({ v: 1, b: { '3': { k: 'guest' }, '5': { k: 'acc', id: 'g:a' } } });
        /* the stale record unchanged: still none after a reload, and the user's choice replaces it */
        const d6 = detach();
        const d6r = scene([acc('a', 1)], null, Object.assign({}, p1), d6.sess, d6.store);
        const d6None = d6r.fn<GetF>('lmMbPaccGet')(0) === null && d6r.fn<GetF>('lmMbPaccGet')(12) === null;
        check('#240 review 7701312596 PACC-R11: a detached tab and a detached reload never write over a newer record (also with an earlier page\'s mark); a record another tab changed is read and kept under this tab\'s choice (in the tab and after a reload); the unchanged stale record still reads as none',
            okDetachedNewer && okReloadNewer && okLegacyNewer && okOtherTab && okOtherReload && d6None,
            JSON.stringify({ okDetachedNewer, d1Set, okReloadNewer, d2Set, okLegacyNewer, d3Set, okOtherTab, d4Read, d4Store: d4.store['lmMbProfileAcc'], okOtherReload, d6None }));

        /* #240 review 7707592464 PACC-R08 residual / PACC-R12: this device's own rewrite (lmMbPaccLocalStep) writes
         * nothing itself: it names the bound places (kept by the rewrite) and the write the rewrite commits with the
         * profile lists (a binding a new hidden place takes goes; a record this tab detached from is emptied); refused
         * or newer: null (the rewrite waits); nothing stored: no write. The write committed, a fresh read, a reload
         * and a new tab find each binding on its own place, also with the write and removal refused before */
        type LocalF = Fn<[number], { bound: number[]; step(added: number): { key: string; raw: string | null; text: string } | null; done(): void } | null>;
        const localOf = (sc: { fn<T>(n: string): T }): LocalF => { const f = sc.fn<LocalF | undefined>('lmMbPaccLocalStep'); return typeof f === 'function' ? f : () => null; };
        const l1 = scene([acc('a', 1)], b8, Object.assign({}, p1));
        const st1 = localOf(l1)(10);
        const w0 = st1 ? st1.step(0) : 'x', w2 = st1 ? st1.step(2) : null, w3 = st1 ? st1.step(3) : null;
        const okBound = !!st1 && JSON.stringify(st1.bound) === '[0,1,12]' && w0 === null && w2 === null && !!w3 && w3.key === 'lmMbProfileAcc' && w3.raw === JSON.stringify(b8) &&
            w3.text === JSON.stringify({ v: 1, b: { '0': { k: 'acc', id: 'g:a' }, '1': { k: 'guest' } } }) && l1.store['lmMbProfileAcc'] === JSON.stringify(b8);
        if (w3) { l1.store['lmMbProfileAcc'] = w3.text; st1!.done(); }
        const gl1 = l1.fn<GetF>('lmMbPaccGet');
        const re = scene([acc('a', 1)], null, Object.assign({}, p1), {}, l1.store);
        const okAfter = JSON.stringify(gl1(1)) === '{"k":"guest"}' && gl1(12) === null && JSON.stringify(re.fn<GetF>('lmMbPaccGet')(0)) === '{"k":"acc","id":"g:a"}' && re.fn<GetF>('lmMbPaccGet')(12) === null;
        const l2 = scene([acc('a', 1)], b8, Object.assign({}, p1));
        l2.flags.get = true;
        const refusedL = localOf(l2)(10);
        const newerL = localOf(scene([acc('a', 1)], { v: 2, b: {} }, Object.assign({}, p1)))(10);
        const noneL = localOf(scene([acc('a', 1)], null, Object.assign({}, p1)))(10);
        /* detached by a refused remap before: the record is emptied in the rewrite's own write, a new tab reads none */
        const l3 = detach();
        const st3 = localOf(l3)(10), w30 = st3 ? st3.step(0) : null;
        if (w30) { l3.store['lmMbProfileAcc'] = w30.text; st3!.done(); }
        const tab3 = scene([acc('a', 1)], null, Object.assign({}, p1), {}, l3.store);
        const okDetached = !!st3 && st3.bound.length === 0 && !!w30 && w30.text === JSON.stringify({ v: 1, b: {} }) && tab3.fn<GetF>('lmMbPaccGet')(0) === null && tab3.fn<GetF>('lmMbPaccGet')(12) === null;
        check('#240 review 7707592464 PACC-R08 residual / PACC-R12: this device\'s own rewrite gets the bound places and the one write it commits with the profile lists (a binding a new hidden place takes goes, a detached record is emptied), nothing written by itself; refused or newer: the rewrite waits; after the commit a fresh read and a new tab find each binding on its own place',
            okBound && okAfter && refusedL === null && newerL === null && !!noneL && noneL.bound.length === 0 && noneL.step(3) === null && okDetached,
            JSON.stringify({ okBound, st1: st1 && st1.bound, w0, w2, w3, okAfter, refusedL, newerL, okDetached, w30 }));
    }

    /* #240 review PACC-R09: a confirmed login whose account was removed from this device's list is a connection,
     * not a verified account (anon, never green); a P1 Guest choice shows Guest while P1 keeps its main login */
    {
        const s10 = scene([acc('a', 1)], null, Object.assign({}, p1));
        const u10 = s10.unit(2, 2);
        s10.fn<Fn<[PaccUnit, unknown], boolean>>('lmMbAccSend')(u10, s10.fn<Fn<[string], unknown>>('lmMbAccById')('g:a'));
        u10.ready = true;
        const view10 = s10.fn<Fn<[number], PaccView & { anon: boolean }>>('lmMbPaccView');
        const known = view10(2);
        s10.fn<Fn<[string], void>>('lmMbAccRemove')('g:a');
        const gone10 = view10(2);
        const okAnon = known.state === 'signedIn' && known.anon === false && !!known.acc && gone10.state === 'signedIn' && gone10.anon === true && gone10.acc === null && u10.sent.length === 1;
        const badgeSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'app', 'app-profiles.js'), 'utf8');
        const uiSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'app', 'app-ui-bindings.js'), 'utf8');
        const okTone = /v\.state === 'signedIn' && !p1Other && !v\.pending && !v\.anon \? 'ok' : 'off'/.test(badgeSrc) && !/lm-pacc-wait/.test(badgeSrc);
        check('#240 review PACC-R09 (#290): a unit signed in with an account then removed from the list is signed in anon (never green); badges use only green/red/grey',
            okAnon && okTone, JSON.stringify({ known: { state: known.state, anon: known.anon }, gone10: { state: gone10.state, anon: gone10.anon, acc: gone10.acc }, okTone }));
        /* PACC-R10: the account menu's confirmation checks the unit and its connection, not only the slot number */
        check('#240 review PACC-R10: the account menu saves a choice only for the same unit on the same connection it was opened for (a replaced unit or a reconnect in that slot: stale)',
            /now\.unit !== v\.unit \|\| \(!!v\.unit && v\.unit\.connectionGeneration !== vGen\)/.test(uiSrc) && /var vGen = v\.unit \? v\.unit\.connectionGeneration : -1;/.test(uiSrc));
        /* #290 compact slot-based menu: P1 has only Automatic and Guest; secondary has Guest, saved accounts, Add FB/Google, no Auto, no Show in Profiles tab, no separate reauth row */
        const hasP1Only = /if \(v\.slot === 1\)/.test(uiSrc) && uiSrc.indexOf("L('game2.pacc.auto')", uiSrc.indexOf('if (v.slot === 1)')) < uiSrc.indexOf('item(\'off\', \'\', L(\'game2.pacc.guest\'), \'\', v.policy !== \'acc\'');
        const secPart = uiSrc.slice(uiSrc.indexOf("item('off', '', L('game2.pacc.guest'), '', v.policy !== 'acc'"));
        check('#240 / #290 compact profile account menu: P1 shows only Automatic and Guest; secondary selector has Guest, saved accounts (duplicate disambiguation), Add Facebook/Google, without Automatic, Show in Profiles tab, or separate reauth row',
            hasP1Only && /lmMbAccList\(\)/.test(secPart) && /aliasCounts\[ak\] > 1/.test(secPart) &&
            /game2\.mbAcc\.addFacebook/.test(secPart) && /game2\.mbAcc\.addGoogle/.test(secPart) &&
            !/game2\.pacc\.auto/.test(secPart) && !/game2\.pacc\.view/.test(uiSrc) && !/game2\.pacc\.reauth\b/.test(uiSrc));
        /* #290: distinct Google accounts sharing a display name keep separate entries by account id (g:sub), while identical id updates in-place */
        const dCtx = scene([], null, Object.assign({}, p1));
        dCtx.ctx['_lmDecodeJwtPayload'] = (t: unknown) => {
            if (t === 'tok.1' || t === 'tok.1b') return { sub: 'sub1', exp: Math.floor(far / 1000), name: 'Jim' };
            if (t === 'tok.2') return { sub: 'sub2', exp: Math.floor(far / 1000), name: 'Jim' };
            return null;
        };
        const saveD = dCtx.fn<Fn<[string, string], unknown>>('lmMbAccSave');
        saveD('google', 'tok.1');
        saveD('google', 'tok.2');
        saveD('google', 'tok.1b');
        const savedList = dCtx.fn<Fn<[], Array<{ id: string; name: string; token: string }>>>('lmMbAccList')();
        check('#290 distinct accounts sharing a display name are preserved by id while matching id updates in-place',
            savedList.length === 2 && savedList[0]!.id === 'g:sub1' && savedList[0]!.token === 'tok.1b' && savedList[1]!.id === 'g:sub2' && savedList[1]!.name === 'Jim',
            JSON.stringify(savedList));
    }

    /* R04: another tab's choices are kept (read-modify-write per place) and read again on its storage event; a refresh answer after the choice changed is not used */
    const s9 = scene([acc('a', 1), acc('old', 2, Date.now() - 1000)], { v: 1, b: { '2': { k: 'acc', id: 'g:old' } } }, Object.assign({}, p1));
    const get9 = s9.fn<Fn<[number], { k: string; id?: string } | null>>('lmMbPaccGet');
    get9(2);
    s9.store['lmMbProfileAcc'] = JSON.stringify({ v: 1, b: { '2': { k: 'acc', id: 'g:old' }, '4': { k: 'guest' } } });
    s9.fn<Fn<[number, unknown], boolean>>('lmMbPaccSet')(5, { k: 'acc', id: 'g:a' });
    const both = JSON.parse(s9.store['lmMbProfileAcc'] || '{}') as { b?: Record<string, unknown> };
    const okRmw = !!both.b && !!both.b['4'] && !!both.b['5'] && !!both.b['2'];
    s9.store['lmMbProfileAcc'] = JSON.stringify({ v: 1, b: { '2': { k: 'acc', id: 'g:old' }, '6': { k: 'guest' } } });
    const onStorage = s9.listeners['storage'];
    if (onStorage) onStorage({ key: 'lmMbProfileAcc' });
    const okEvent = !!onStorage && get9(6) !== null && get9(5) === null;
    /* P2 (profile 2) refreshes g:old silently; the user chooses Guest for profile 2 meanwhile: the late token is not sent, P2 decides again */
    let gis: ((t: string | null) => void) | null = null;
    s9.ctx['_lmGisRefresh'] = (cb: (t: string | null) => void) => { gis = cb; };
    const r9 = s9.unit(2, 2);
    const dec9 = s9.fn<Fn<[PaccUnit], boolean>>('lmMbPaccLogin')(r9);
    const waiting = r9._lmPaccGen === 1 && typeof gis === 'function';
    s9.fn<Fn<[number, unknown], boolean>>('lmMbPaccSet')(2, { k: 'guest' });
    const cb9 = gis as ((t: string | null) => void) | null;
    if (cb9) cb9('jwt.old');
    const okStale = dec9 && waiting && r9.sent.length === 0 && r9.spawned.length === 0 && r9.resumed === 1;
    check('#240 review PACC-R04: a choice is written over what localStorage holds now (another tab\'s choices for other profiles kept), another tab\'s write is read again on its storage event, and a silent refresh answered after the profile\'s choice changed sends nothing (the player decides again)',
        okRmw && okEvent && okStale, JSON.stringify({ okRmw, both, okEvent, okStale, dec9, waiting, sent: r9.sent, spawned: r9.spawned, resumed: r9.resumed }));

    /* owner report 2026-12-15 ("sign in needed? it should auto sign in"): a profile bound to a saved Google account
     * whose token expired (a reload) signs in on its own. Google not asked yet (its library loading, another refresh
     * waiting: notAsked) is no failed refresh: asked again each second within the 20 s bound, then signed in, no
     * hold; never asked in 20 s: held but with no 10 min wait, and the 5 min check signs it in again on its own; a
     * refusal by Google itself: held, the badge says one click signs it in (that click calls the sign-in), and once
     * the 10 min wait is over the check tries again on its own; on Expanding Land no such click is offered */
    {
        type Timer = { f: () => void; ms: number; done?: boolean };
        const sceneOf = (more?: Array<Record<string, unknown>>) => {
            const s = scene([acc('old', 2, Date.now() - 1000)].concat(more || []), { v: 1, b: { '2': { k: 'acc', id: 'g:old' } } }, Object.assign({}, p1));
            const timers: Timer[] = [];
            s.ctx['setTimeout'] = (f: () => void, ms: number) => { timers.push({ f, ms }); return timers.length; };
            const fire = (ms: number) => { for (const t of timers.slice()) if (t.ms === ms && !t.done) { t.done = true; t.f(); } };
            return { s, timers, fire };
        };
        const accOf = (s: ReturnType<typeof scene>) => s.fn<Fn<[string], { failAt?: number } | null>>('lmMbAccById')('g:old');
        const needs = (s: ReturnType<typeof scene>) => s.fn<Fn<[unknown], boolean>>('lmMbPaccNeedsClick')(s.fn<Fn<[number], unknown>>('lmMbPaccView')(2));
        /* A: not asked twice (loading), then Google answers: signed in, never held, no retry wait */
        const a = sceneOf();
        let calls = 0, answer: ((t: string | null, w?: boolean) => void) | null = null;
        a.s.ctx['_lmGisRefresh'] = (cb: (t: string | null, w?: boolean) => void) => { calls++; if (calls < 3) cb(null, true); else answer = cb; };
        const ua = a.s.unit(2, 2);
        a.s.fn<Fn<[PaccUnit], boolean>>('lmMbPaccLogin')(ua);
        a.fire(1000); a.fire(1000);
        const answerA = answer as ((t: string | null, w?: boolean) => void) | null;
        if (answerA) answerA('jwt.old');
        const okA = calls === 3 && ua.sent.join() === 'jwt.old' && ua._lmPaccHold !== 1 && !(accOf(a.s) || {}).failAt;
        /* B: never asked within the bound: held with no retry wait; the 5 min check resumes it on its own */
        const b = sceneOf();
        let callsB = 0;
        b.s.ctx['_lmGisRefresh'] = (cb: (t: string | null, w?: boolean) => void) => { callsB++; cb(null, true); };
        const ub = b.s.unit(2, 2);
        b.s.fn<Fn<[PaccUnit], boolean>>('lmMbPaccLogin')(ub);
        for (let k = 0; k < 5; k++) b.fire(1000);
        b.fire(20000);
        const heldB = ub._lmPaccHold === 1 && !(accOf(b.s) || {}).failAt;
        b.s.fn<Fn<[], void>>('lmMbAccDue')();
        const okB = heldB && callsB >= 5 && ub.resumed === 1 && ub._lmPaccHold === -1 && ub.sent.length === 0;
        /* C: Google refuses (no notAsked): held with the 10 min wait; the badge says one click signs in; no retry
         * inside the wait, one after it; Expanding Land offers no such click */
        const c = sceneOf();
        c.s.ctx['_lmGisRefresh'] = (cb: (t: string | null) => void) => { cb(null); };
        const uc = c.s.unit(2, 2);
        c.s.fn<Fn<[PaccUnit], boolean>>('lmMbPaccLogin')(uc);
        c.fire(20000);
        const failAtC = (accOf(c.s) || {}).failAt || 0;
        const heldC = uc._lmPaccHold === 1 && failAtC > 0 && needs(c.s);
        c.s.fn<Fn<[], void>>('lmMbAccDue')();
        const waitC = uc.resumed === 0;
        accOf(c.s)!.failAt = failAtC - 11 * 60000;
        c.s.fn<Fn<[], void>>('lmMbAccDue')();
        const againC = uc.resumed === 1;
        c.s.lm['serverType'] = 'expandingland';
        uc._lmPaccHold = 1;
        const elC = needs(c.s) === false;
        const badgeSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'app', 'app-profiles.js'), 'utf8');
        const uiSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'app', 'app-ui-bindings.js'), 'utf8');
        const okUi = /lmMbPaccNeedsClick\(v\)\)\s*parts\.push\(L\('game2\.pacc\.reauthTip'/.test(badgeSrc) &&
            !/lmMbAccAdd\(v0\.wantProvider, v0\.wantId\)/.test(uiSrc);
        check('owner report 2026-12-15 / #290: a bound saved account retries silent login within its existing bound, resumes after the wait, and exposes reauth guidance without starting sign-in when its menu opens; none offered on Expanding Land',
            okA && okB && heldC && waitC && againC && elC && okUi,
            JSON.stringify({ okA, calls, sentA: ua.sent, holdA: ua._lmPaccHold, okB, callsB, heldB, resumedB: ub.resumed, heldC, failAtC, waitC, againC, elC, okUi }));

        /* #240 review 7720642920 PACC-R19: Google ready late, its request still open when the run's 20 s are over.
         * The run waits for Google's own answer (bounded: 16 s more), so a late token is saved (no 10 min wait; the
         * held unit signs in at the next check) and a refusal at Google's deadline is one; the next account's refresh
         * starts only after it and a late answer of the old request changes nothing; a request never answered ends
         * the run after the grace without a retry wait. Before: the run ended at 20 s with a 10 min wait */
        type GisCb = (t: string | null, w?: boolean) => void;
        type AccX = { failAt?: number; busy?: boolean; token?: string };
        const accX = (s: ReturnType<typeof scene>, id: string) => s.fn<Fn<[string], AccX | null>>('lmMbAccById')(id) || {};
        /* D: not asked twice (loading), then asked; 20 s over with it open; Google answers late with the token */
        const d = sceneOf();
        let callsD = 0, answerD: GisCb | null = null;
        d.s.ctx['_lmGisRefresh'] = (cb: GisCb) => { callsD++; if (callsD < 3) cb(null, true); else answerD = cb; };
        const ud = d.s.unit(2, 2);
        d.s.fn<Fn<[PaccUnit], boolean>>('lmMbPaccLogin')(ud);
        d.fire(1000); d.fire(1000);
        d.fire(20000);
        const openD = callsD === 3 && !!accX(d.s, 'g:old').busy && !accX(d.s, 'g:old').failAt;
        const lateD = answerD as GisCb | null;
        if (lateD) lateD('jwt.old');
        const savedD = !accX(d.s, 'g:old').busy && !accX(d.s, 'g:old').failAt && accX(d.s, 'g:old').token === 'jwt.old';
        const r0 = ud.resumed;
        d.s.fn<Fn<[], void>>('lmMbAccDue')();
        const okD = openD && savedD && (ud.sent.join() === 'jwt.old' || ud.resumed === r0 + 1);
        /* E: the same, Google refuses at its deadline; another account's refresh queued meanwhile */
        const e = sceneOf([acc('two', 3, Date.now() - 1000)]);
        const cbsE: GisCb[] = [], hintsE: string[] = [];
        e.s.ctx['_lmGisRefresh'] = (cb: GisCb, hint?: string) => { cbsE.push(cb); hintsE.push(String(hint)); };
        const ue = e.s.unit(2, 2);
        e.s.fn<Fn<[PaccUnit], boolean>>('lmMbPaccLogin')(ue);
        let twoOk: boolean | null = null;
        e.s.fn<Fn<[unknown, (ok: boolean) => void], void>>('lmMbAccRefresh')(e.s.fn<Fn<[string], unknown>>('lmMbAccById')('g:two'), (ok: boolean) => { twoOk = ok; });
        e.fire(20000);
        const queuedE = hintsE.length === 1 && !accX(e.s, 'g:old').failAt;
        cbsE[0]!(null);
        const refusedE = !!accX(e.s, 'g:old').failAt && hintsE.length === 2 && hintsE[1] === 'two@example.com';
        cbsE[0]!('jwt.old');
        const lateIgnoredE = twoOk === null && accX(e.s, 'g:old').token !== 'jwt.old';
        if (cbsE[1]) cbsE[1]('jwt.two');
        const okE = queuedE && refusedE && lateIgnoredE && twoOk === true;
        /* F: asked, never answered: the run ends after the grace, no retry wait, nothing asked again */
        const f = sceneOf();
        let callsF = 0;
        f.s.ctx['_lmGisRefresh'] = () => { callsF++; };
        f.s.fn<Fn<[PaccUnit], boolean>>('lmMbPaccLogin')(f.s.unit(2, 2));
        f.fire(20000);
        const stillF = !!accX(f.s, 'g:old').busy;
        f.fire(16000);
        const okF = stillF && !accX(f.s, 'g:old').busy && !accX(f.s, 'g:old').failAt && callsF === 1;
        check('#240 review 7720642920 PACC-R19: a saved Google account\'s refresh whose request is still open at the run\'s 20 s waits for Google\'s own answer (bounded): a late token is saved with no 10 min wait and the held unit signs in at the next check, a refusal at Google\'s deadline is one, the next queued account starts only after it and a late answer of the old request changes nothing, a request never answered ends after the grace with no retry wait',
            okD && okE && okF,
            JSON.stringify({ openD, savedD, sentD: ud.sent, resumedD: ud.resumed - r0, callsD, queuedE, refusedE, lateIgnoredE, twoOk, hintsE, stillF, okF, callsF }));
    }

    /* #240 review 7711057366 (PACC-R13, R14, R15, R17), synthetic accounts and fake providers only */
    {
        type View = { acc: { id: string } | null; state: string; provider: string };
        type U = PaccUnit & { _lmPendBound?: () => boolean };
        const s = scene([acc('a', 1), acc('b', 2), acc('c', 3), acc('d', 4), acc('e', 5, Date.now() - 1000)], { v: 1, b: { '2': { k: 'acc', id: 'g:a' }, '5': { k: 'acc', id: 'g:c' } } }, { context: 'google', accessToken: 'jwt.main' });
        const view = s.fn<Fn<[number], View>>('lmMbPaccView'), login = s.fn<Fn<[PaccUnit], boolean>>('lmMbPaccLogin');
        const set = s.fn<Fn<[number, unknown], boolean>>('lmMbPaccSet'), byId = s.fn<Fn<[string], { unit?: unknown } | null>>('lmMbAccById');
        const userOf = (id: string) => s.fn<Fn<[unknown], string>>('lmMbAccUser')(byId(id));
        const reconnect = (u: PaccUnit) => { u.connectionGeneration++; u.accessTokenSent = false; u.ready = false; u.sent = []; };
        /* R13: P2 plays profile 2 with A; the profile is given B and P2 reconnects: B is sent and shown, A is free
         * again; then Guest: B is free, nothing named; a send that fails rolls its reservation back */
        const u2 = s.unit(2, 2);
        login(u2);
        const withA = (view(2).acc || { id: '' }).id;
        set(2, { k: 'acc', id: 'g:b' });
        reconnect(u2);
        login(u2);
        const withB = (view(2).acc || { id: '' }).id, aFree = userOf('g:a') === '' && !(byId('g:a') || {}).unit, bUser = userOf('g:b');
        set(2, { k: 'guest' });
        reconnect(u2);
        login(u2);
        const guestOk = view(2).acc === null && userOf('g:b') === '' && u2.sent.length === 0 && u2.spawned.indexOf('hello') >= 0;
        const okR13 = withA === 'g:a' && withB === 'g:b' && aFree && bUser === 'P2' && guestOk;
        /* R14: P3 (Automatic) gets the popup's cached token of C, which profile 5 is given: not sent (the same rule
         * as the bank's pick), the decision goes on; a free account's token whose send fails is not recorded */
        const m = s.ctx['master'] as Record<string, unknown>;
        m['context'] = 'facebook';
        m['accessTokenGPlus'] = 'jwt.c';
        m['accessTokenGPlusAt'] = Date.now();
        const u3 = s.unit(3, 3);
        s.fn<Fn<[PaccUnit], void>>('MultiTokenReady')(u3);
        const cNotSent = u3.sent.length === 0 && u3.resumed === 1 && !(byId('g:c') || {}).unit;
        m['accessTokenGPlus'] = 'jwt.d';
        const u4 = s.unit(4, -1); // legacy unprofiled unit: preserve the failed-send reservation check
        u4.sendGplusToken = function (t: string) { this.sent.push(t); };
        s.fn<Fn<[PaccUnit], void>>('MultiTokenReady')(u4);
        const dNotKept = u4.sent.join() === 'jwt.d' && !(byId('g:d') || {}).unit;
        const okR14 = cNotSent && dNotKept;
        /* B10: the popup's answer comes after P1 logged out (no main provider to match) or its token was not sent:
         * the unit that waited plays as a guest (its wait is over), it is not left connected with no spawn */
        const sOut = scene([acc('a', 1)], null, { context: '', accessTokenGPlus: 'jwt.z', accessTokenGPlusAt: Date.now() });
        const uOut = sOut.unit(3, -1);
        sOut.fn<Fn<[PaccUnit], void>>('MultiTokenReady')(uOut);
        const sNo = scene([acc('a', 1)], null, { context: 'google', accessToken: 'jwt.main', accessTokenFB: 'fb.t', accessTokenFBAt: Date.now() });
        const uNo = sNo.unit(3, -1);
        uNo.sendFbToken = function () { /* the socket refused it: nothing sent */ };
        sNo.fn<Fn<[PaccUnit], void>>('MultiTokenReady')(uNo);
        check('B10 MultiTokenReady: an answer with no token to send (P1 logged out meanwhile, or the send refused) ends as a guest spawn, never a connected unit with no spawn',
            uOut.sent.length === 0 && uOut.spawned.join() === 'hello' && uNo.sent.length === 0 && uNo.spawned.join() === 'hello', JSON.stringify({ out: uOut.spawned, no: uNo.spawned }));
        /* R15: P6's Automatic refresh of E runs; the profile is given Guest meanwhile: E is not sent, the socket
         * decides again; P7's popup answer arrives after its profile was given an account: decided again, nothing sent */
        let gis: ((t: string | null) => void) | null = null;
        const s6 = scene([acc('e', 5, Date.now() - 1000)], null, { context: 'google', accessToken: 'jwt.main' });
        s6.ctx['_lmGisRefresh'] = (cb: (t: string | null) => void) => { gis = cb; };
        const u6 = s6.unit(6, 6);
        s6.fn<Fn<[PaccUnit], boolean>>('lmMbAccLogin')(u6);
        s6.fn<Fn<[number, unknown], boolean>>('lmMbPaccSet')(6, { k: 'guest' });
        const g6 = gis as ((t: string | null) => void) | null;
        if (g6) g6('jwt.e');
        const eNotSent = !!g6 && u6.sent.length === 0 && u6.resumed === 1 && !(s6.fn<Fn<[string], { unit?: unknown } | null>>('lmMbAccById')('g:e') || {}).unit;
        const u7 = s.unit(5, 7) as U;
        u7._lmPendBound = () => true;
        set(7, { k: 'acc', id: 'g:b' });
        m['accessTokenGPlus'] = 'jwt.d';
        s.fn<Fn<[PaccUnit, boolean], void>>('MultiTokenReady')(u7, true);
        const popupRedecided = u7.sent.length === 0 && u7.resumed === 1;
        const spawnSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'spect', 'unit-spawn.js'), 'utf8');
        const endRedecides = /if \(guest && bound && typeof lmMbPaccBound === 'function' && lmMbPaccBound\(this\)\) \{\s*this\._lmUnitSync\('login end'\);\s*this\.getTheOppositeSocialToken\(\);/.test(spawnSrc);
        const okR15 = eNotSent && popupRedecided && endRedecides;
        /* R17: P1 (profile 0) on Expanding Land shows its own confirmed login (Discord here), an attempt as
         * connecting, none as a guest; agar.io's rule unchanged */
        s.lm['serverType'] = 'expandingland';
        s.lm['_lmElTokenHost'] = true;
        s.ctx['_lwAuth'] = { provider: 'discord', state: 'logged_in' };
        s.lm['loginConfirmed'] = true;
        const elIn = view(0);
        /* #240 review 7720642920 PACC-R18: _lwAuth.state survives a logout and a retry: signed in only with this
         * socket's confirmation (loginConfirmed) and no retry running. A kept logged_in during a retry or with the
         * token sent is connecting; refused (no confirmation, nothing sent) inactive; confirmed again signed in; a
         * new game connection (loginConfirmed and accessTokenSent reset) inactive, then connecting once sent */
        s.lm['loginConfirmed'] = false; s.ctx['_lwAuthRetrying'] = true;
        const elRetry = view(0).state;
        s.ctx['_lwAuthRetrying'] = false; s.lm['accessTokenSent'] = true;
        const elSent = view(0).state;
        s.lm['accessTokenSent'] = false;
        const elRefused = view(0).state;
        s.lm['loginConfirmed'] = true; s.lm['accessTokenSent'] = true;
        const elFresh = view(0).state;
        s.lm['loginConfirmed'] = false; s.lm['accessTokenSent'] = false;
        const elNewConn = view(0).state;
        s.lm['accessTokenSent'] = true;
        const elNewSent = view(0).state;
        const okR18 = elRetry === 'connecting' && elSent === 'connecting' && elRefused === 'inactive' && elFresh === 'signedIn' && elNewConn === 'inactive' && elNewSent === 'connecting';
        s.lm['accessTokenSent'] = false;
        (s.ctx['_lwAuth'] as Record<string, unknown>)['state'] = 'waiting_server';
        const elWait = view(0).state;
        s.ctx['_lwAuth'] = { provider: null, state: 'idle' };
        const elNone = view(0).state;
        s.lm['serverType'] = 'agario';
        m['context'] = 'google';
        s.lm['loginConfirmed'] = true;
        const agIn = view(0).state;
        const okR17 = elIn.state === 'signedIn' && elIn.provider === 'discord' && elWait === 'connecting' && elNone === 'guest' && agIn === 'signedIn' && okR18;
        check('#240 review 7711057366 PACC-R13/R14/R15/R17: the badge names the account this connection sent (A -> B -> Guest, the old account freed), a cached token of an account given to another profile is not sent and an account is recorded only after its send; an Automatic refresh or popup answered after the profile was given a choice sends nothing and decides again (also the popup\'s end); P1 on Expanding Land shows its own confirmed login (PACC-R18: this socket\'s confirmation, a kept login state during a retry or with the token sent is connecting)',
            okR13 && okR14 && okR15 && okR17,
            JSON.stringify({ withA, withB, aFree, bUser, guestOk, cNotSent, u3: u3.sent, dNotKept, eNotSent, u6: { sent: u6.sent, resumed: u6.resumed }, popupRedecided, endRedecides, elIn: { s: elIn.state, p: elIn.provider }, elWait, elNone, agIn, elRetry, elSent, elRefused, elFresh, elNewConn, elNewSent }));
    }
}

/* #233 (owner 2026-12-14): every roster row's signal bars from its own connection's world-update gaps
 * (proto-arena.js legendmod._lmWuGapStep / _lmWuGapStats), never the main connection's ping for a unit */
if (groups.on()) {
    const arena = sourceAst.symbols(fs.readFileSync('LMexpress/engine/core/world/proto-arena.js', 'utf8'), 'proto-arena.js');
    const roster = sourceAst.symbols(fs.readFileSync('LMexpress/engine/core/app/app-multibox-roster.js', 'utf8'), 'app-multibox-roster.js');
    type Gap = { gaps: Float64Array; n: number; i: number };
    type Conn = { socket: unknown; ping?: number; _lmWuGap?: Gap };
    const clock = { t: 0 };
    const sCtx: Record<string, unknown> = { window: null, performance: { now: () => clock.t }, drawRender: { ping: 300 }, Math };
    sCtx['window'] = sCtx;
    vm.createContext(sCtx);
    vm.runInContext('var legendmod = { socket: "s1", ' + arena.symbol('_lmWuGapStep') + ', ' + arena.symbol('_lmWuGapStats') + ' };\n' + roster.symbol('_lmMbSignalBars'), sCtx);
    const p1 = sCtx['legendmod'] as Conn & { _lmWuGapStep(c: Conn, at: number): void };
    const step = (c: Conn, at: number) => p1._lmWuGapStep(c, at);
    const bars = sCtx['_lmMbSignalBars'] as (p: Conn, st: string) => number;
    const feed = (c: Conn, gaps: (k: number) => number, count: number) => { let t = 1000; for (let k = 0; k < count; k++) { t += gaps(k); step(c, t); } return t; };
    /* P1 and a unit, both steady at 25 per second; a jittery unit (bunched pairs); a stalled one */
    const u2: Conn = { socket: 'u2' }, u3: Conn = { socket: 'u3' }, u4: Conn = { socket: 'u4' }, u5: Conn = { socket: 'u5' };
    const at = (t: number, c: Conn, st: string) => { clock.t = t; return bars(c, st); };
    const b1 = at(feed(p1, k => 39 + (k % 3), 200) + 20, p1, 'alive');
    feed(u2, k => 39 + (k % 3), 200);
    const ring = u2._lmWuGap!, arr = ring.gaps;
    const b2 = at(feed(u2, () => 40, 100) + 20, u2, 'alive');
    const noAlloc = u2._lmWuGap === ring && ring.gaps === arr && arr.length === 64 && ring.n === 64;
    const b3 = at(feed(u3, k => (k % 2 ? 78 : 2), 120) + 20, u3, 'alive');
    const b4 = at(feed(u4, () => 40, 120) + 5000, u4, 'dead');
    /* a new socket: its old gaps are not its numbers; no gaps yet: its own ping, never P1's */
    u2.socket = 'u2b';
    const b2new = bars(u2, 'alive');
    u5.ping = 120;
    const b5 = bars(u5, 'alive');
    const b6 = bars(u2, 'connecting');
    check('#233 signal bars: each roster row from its own connection (64-gap ring, allocated once): P1 steady but its own ping 300 = 1, a steady unit = 4 (not P1\'s ping), bunched updates <= 2, a 5 s stall = 1, a new socket drops its old gaps, a unit with no gaps its own ping only, connecting none',
        noAlloc && b1 === 1 && b2 === 4 && b3 <= 2 && b3 >= 1 && b4 === 1 && b2new === 4 && b5 === 3 && b6 === 0,
        JSON.stringify({ noAlloc, b1, b2, b3, b4, b2new, b5, b6, n: ring.n }));
    /* DLM-R06: a stall after only one update (no gap measured yet) is still seen; recovery, a second
     * stall, a new socket and no update yet; another unit stays steady (no shared state) */
    const u6: Conn = { socket: 'u6' }, u7: Conn = { socket: 'u7' }, u8: Conn = { socket: 'u8' };
    const fresh = bars(u8, 'alive');
    step(u6, 1000);
    const one = at(1100, u6, 'alive');
    const t7 = feed(u7, () => 40, 120);
    const stall1 = at(6000, u6, 'alive');
    clock.t = t7 + 20;
    const steady7 = bars(u7, 'alive');
    step(u6, 6000);
    const recovered = at(6020, u6, 'alive');
    const stall2 = at(8100, u6, 'alive');
    u6.socket = 'u6b';
    const newSock = bars(u6, 'alive');
    step(u6, 9000);
    const newOne = at(9100, u6, 'alive');
    const newStall = at(11200, u6, 'alive');
    const p1Clean = !('_lmWuGap' in (p1 as object)) || p1._lmWuGap !== u6._lmWuGap;
    check('DLM-R06 signal bars: a stall after the first update = 1 (no gap measured yet), recovery = 4, a second stall 2 s later = 1 (one long gap does not stretch the limit), a new socket starts again (4, then 1 after its own stall), no update yet = 4, another unit steady = 4',
        fresh === 4 && one === 4 && stall1 === 1 && steady7 === 4 && recovered === 4 && stall2 === 1 && newSock === 4 && newOne === 4 && newStall === 1 && p1Clean,
        JSON.stringify({ fresh, one, stall1, steady7, recovered, stall2, newSock, newOne, newStall, p1Clean }));
}

/* #253 RC-05: one manual action policy (runtime-globals.js LmActionPolicy, its instance lmActionPolicy) for the
 * main player and the Multibox units. The real P1 sendPosition (ws-aim-auth.js) and the real unit aim
 * (unit-send.js _lmAimTarget) aim alike with Limit position in all 8 directions and with the cursor on the centre
 * (no direction yet: the cursor, MB-A04; P1 ran 50000 off in the dance clock's direction before); the inactive
 * aim, the 1 s keepalive, the split opcodes and the player comparison are the policy's (MB-A03/05/06/07/08) */
if (groups.on()) {
    const pol = vm.createContext({ window: {}, Date, Math, Number });
    testHelpers.loadActionPolicy(pol);
    type Policy = {
        lineAim(o: { x: number; y: number }, s: boolean, cx: number, cy: number, ox: number, oy: number, last: number | undefined, now: number): number;
        inactiveAim(m: string, p: boolean, o: boolean): string;
        repeats(...a: unknown[]): boolean;
        multiSplitOp(t: string, n: number): number;
        actionKind(op: number): number;
        sameUnit(a: object, b: object): boolean;
    };
    const P = vm.runInContext('lmActionPolicy', pol) as Policy;
    /* P1: the real sendPosition, its centre playerX/Y (no lmPlayerPoint here), raw = world (no Rotate Map) */
    const p1Sent: number[][] = [];
    const p1: Record<string, unknown> = {
        play: true, pause: false, dance: false, lineSplitActive: false, socket: {}, _connectSeq: 1, _lmLife: 1, protocolKey: 9,
        cursorX: 0, cursorY: 0, playerX: 100, playerY: 200, viewXTrue: 100, viewYTrue: 200, vector: [[false, false]], vnr: 0,
        serverType: 'agario', integrity: false, isSocketOpen: () => true, _lmConnIs: () => true, translateX: (x: number) => x, translateY: (y: number) => y,
        createView: (n: number) => new DataView(new ArrayBuffer(n)), sendMessage: (v: DataView) => { p1Sent.push([v.getInt32(1, true), v.getInt32(5, true)]); return true; }
    };
    const p1Ctx: Record<string, unknown> = {
        console, DataView, ArrayBuffer, Date, Number, Math, legendmod: p1, application: {}, autoPlay: false, multiboxPlayerEnabled: 0, multiboxFollowMouse: false,
        lockPosition: false, followStraight: true, userBots: { startedBots: false, isAlive: false }, lmAimBackpressure: () => false, lmMbInactiveMode: () => 'stay',
        _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d))
    };
    p1Ctx['window'] = p1Ctx;
    vm.createContext(p1Ctx);
    testHelpers.loadActionPolicy(p1Ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'world', 'ws-aim-auth.js'), 'utf8'), p1Ctx);
    const p1Aim = (dx: number, dy: number): string => {
        p1['cursorX'] = 100 + dx; p1['cursorY'] = 200 + dy; p1Sent.length = 0;
        (p1['sendPosition'] as (...a: unknown[]) => unknown).call(p1, undefined, undefined, undefined, false, false);
        return p1Sent.length ? (p1Sent[0]![0]! - 100) + ',' + (p1Sent[0]![1]! - 200) : 'none';
    };
    /* the unit: its real _lmAimTarget, centre (2000, 3000) of this life, the one you control */
    const usSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'spect', 'unit-send.js'), 'utf8');
    const uCtx: Record<string, unknown> = { Date, Math, Number, followStraight: true, multiboxPlayerEnabled: 2, legendmod: { cursorX: 0, cursorY: 0, dance: false, lineSplitActive: false } };
    uCtx['window'] = uCtx;
    vm.createContext(uCtx);
    testHelpers.loadActionPolicy(uCtx);
    const unit = vm.runInContext('({' + sourceAst.symbols(usSrc, 'unit-send.js').members('_lmAimTarget') + '})', uCtx) as { _lmAimTarget(): number[] } & Record<string, unknown>;
    Object.assign(unit, { number: 2, playerX: 2000, playerY: 3000, _lmLife: 4, _lmCentreLife: 4 });
    const unitAim = (dx: number, dy: number): string => {
        const lm = uCtx['legendmod'] as Record<string, number>;
        lm['cursorX'] = 2000 + dx; lm['cursorY'] = 3000 + dy;
        const a = unit._lmAimTarget();
        return (a[0]! - 2000) + ',' + (a[1]! - 3000);
    };
    /* the cursor on the centre before any direction first (no direction yet), then the 8 directions, then on the centre again (the last one kept) */
    const offs: Array<[number, number]> = [[0, 0], [0, -300], [300, -300], [300, 0], [300, 300], [0, 300], [-300, 300], [-300, 0], [-300, -300], [0, 0]];
    const p1Out = offs.map(([dx, dy]) => p1Aim(dx, dy)), unitOut = offs.map(([dx, dy]) => unitAim(dx, dy));
    const want = ['0,0', '0,-50000', '50000,-50000', '50000,0', '50000,50000', '0,50000', '-50000,50000', '-50000,0', '-50000,-50000', '-50000,-50000'];
    check('#253 MB-A04: Limit position aims alike for P1 (sendPosition) and a unit (_lmAimTarget) through lmActionPolicy.lineAim: the 8 directions 50000 from its own centre, the cursor on the centre before any direction: the cursor, after one: that direction',
        p1Out.join(' ') === want.join(' ') && unitOut.join(' ') === want.join(' '), JSON.stringify({ p1Out, unitOut }));
    const o = { x: 0, y: 0 };
    const dance = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => P.lineAim(o, false, 5, 5, 0, 0, undefined, 40 * k + 1) === k).every(Boolean);
    const inactive = [['target', true, true], ['target', false, true], ['move', true, true], ['move', true, false], ['stay', true, true]]
        .map(([m, p, f]) => P.inactiveAim(m as string, p as boolean, f as boolean)).join();
    /* the keepalive: the same int32 target, key, connection and life within 1 s; anything else goes */
    const rep = [P.repeats(10.4, 20.9, 7, 1, 2, 10, 20, 7, 1, 2, 5000, 5999), P.repeats(10, 20, 7, 1, 2, 10, 20, 7, 1, 2, 5000, 6000), P.repeats(11, 20, 7, 1, 2, 10, 20, 7, 1, 2, 5000, 5100),
        P.repeats(10, 20, 8, 1, 2, 10, 20, 7, 1, 2, 5000, 5100), P.repeats(10, 20, 7, 2, 2, 10, 20, 7, 1, 2, 5000, 5100), P.repeats(10, 20, 7, 1, 3, 10, 20, 7, 1, 2, 5000, 5100),
        P.repeats(0, 0, 7, 1, 2, undefined, undefined, 7, 1, 2, undefined, 100)].join();
    const ops = ['imsolo', 'agar2', 'garix', 'private', 'agario', 'senpa', 'expandingland'].map((t) => [2, 3, 4].map((n) => P.multiSplitOp(t, n)).join('/')).join(' ');
    const kinds = [17, 28, 26, 27, 21, 1, 16, 22, 23].map((op) => P.actionKind(op)).join();
    const id = { target: p1, sock: 1, gen: 2, life: 3, lifeGen: 4, focus: 5 };
    const same = [P.sameUnit(id, { ...id }), ...(['target', 'sock', 'gen', 'life', 'lifeGen', 'focus'] as const).map((k) => P.sameUnit(id, { ...id, [k]: {} }))].join();
    check('#253 RC-05: the policy\'s dance clock, inactive aim, 1 s keepalive (with connection and life, MB-A06), split opcodes (MB-A03), sent action kinds (MB-A07) and player comparison (MB-A08)',
        dance && inactive === 'target,hold,move,hold,hold' && rep === 'true,false,false,false,false,false,false' &&
        ops === '28/26/27 28/26/27 28/26/27 28/26/27 0/0/0 0/0/0 0/0/0' && kinds === '1,2,3,4,-1,0,0,0,0' && same === 'true,false,false,false,false,false,false',
        JSON.stringify({ dance, inactive, rep, ops, kinds, same }));
}

/* #253 RC-06: one coordinate converter (spect/coords.js LmCoordSpaces, its instance lmCoords). The real generated
 * lmWorldToScreen (mb-camera-hud.js) and getCursorPosition (aim-controller.js) are one camera projection both ways:
 * round trips on an off-origin camera at several zooms and viewports, also before the canvas is sized (the inverse
 * fell back to a 0 px viewport, the forward one to the window: ROOT-A09-01). A unit's getX / getY equal its
 * snapshot transform (lmXfFwd of _lmXf) in all four Rotate Map turns, on agar.io and on an Expanding Land main
 * frame with a stale border scale (ROOT-A09-03: the fast path took the main border's scale and centre on its
 * own). Rotate Map's reflection of a cell and a point is self-inverse in every turn of an off-origin map
 * (ROOT-A09-07), and the map circle keeps a pan point on the circle (ROOT-A09-04). */
if (groups.on()) {
    const eng = (p: string): string => fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', p), 'utf8');
    const cCtx: Record<string, unknown> = { Math, Number, Object, innerWidth: 1366, innerHeight: 768 };
    cCtx['window'] = cCtx;
    vm.createContext(cCtx);
    vm.runInContext(eng('spect/coords.js'), cCtx);
    const hudSrc = sourceAst.symbols(eng('core/multibox/mb-camera-hud.js'), 'mb-camera-hud.js').symbol('lmWorldToScreen');
    const aimSrc = sourceAst.symbols(eng('core/world/aim-controller.js'), 'aim-controller.js').symbol('getCursorPosition');
    const ut = sourceAst.symbols(eng('spect/unit-transform.js'), 'unit-transform.js');
    vm.runInContext(hudSrc + '\nvar legendmod = window.legendmod = { ' + aimSrc + ' };\nvar unitXf = ({' + ['getX', 'getY', '_lmXf'].map((m) => ut.members(m)).join(',\n') + '});', cCtx);
    type CLm = Record<string, unknown> & { getCursorPosition(): void; cursorX: number; cursorY: number };
    const LMc = cCtx['legendmod'] as CLm;
    const toScreen = cCtx['lmWorldToScreen'] as (lm: object, p: { x: number; y: number }) => { x: number; y: number };
    /* 1. the camera both ways */
    let maxErr = 0, rounds = 0;
    const views: Array<[number | undefined, number | undefined, number, number, number]> = [[1920, 1080, 1, 5000, -3000], [1280, 720, 0.37, -6900, 6900], [390, 844, 2.5, 123.5, -77.25], [undefined, undefined, 0.8, 4000, 2000]];
    for (const [w, h, z, cx, cy] of views) {
        Object.assign(LMc, { canvasWidth: w, canvasHeight: h, viewScale: z, viewX: 0, viewY: 0, lineSplitActive: false, scanTrickHeld: false });
        cCtx['drawRender'] = { camX: cx, camY: cy };
        for (const [px, py] of [[cx, cy], [cx + 900, cy - 400], [cx - 3333.3, cy + 1234.5], [-7071, 7071]] as Array<[number, number]>) {
            const s = toScreen(LMc, { x: px, y: py });
            LMc['clientX'] = s.x; LMc['clientY'] = s.y;
            LMc.getCursorPosition();
            maxErr = Math.max(maxErr, Math.abs(LMc.cursorX - px), Math.abs(LMc.cursorY - py));
            rounds++;
        }
    }
    check('#253 ROOT-A09-01: the camera projection and the cursor are one converter: ' + rounds + ' round trips (off-origin camera, 4 viewports and zooms, also an unsized canvas) come back within 1e-6',
        rounds === 16 && maxErr < 1e-6, 'max error ' + maxErr);
    /* 2. a unit's fast path and its snapshot, 4 turns x 2 main frames x 2 own mirrors */
    const fwd = cCtx['lmXfFwd'] as (v: number, a: number, T: unknown) => number;
    const unit = cCtx['unitXf'] as Record<string, unknown> & { getX(v: number): number; getY(v: number): number; _lmXf(): unknown };
    let xfBad = 0, xfN = 0;
    for (const el of [false, true]) for (let vnr = 0; vnr < 4; vnr++) for (const s of [1, -1]) {
        cCtx['legendmod'] = Object.assign(LMc, {
            isLegendWorld: el, serverType: el ? 'expandingland' : 'agario', vector: [[0, 0], [1, 0], [0, 1], [1, 1]], vnr,
            mapMinX: -2000, mapMaxX: 12000, mapMinY: -9000, mapMaxY: 3000, mapOffsetX: -5000, mapOffsetY: 3000,
            _lmBorderCX: 5100, _lmBorderCY: -2950, _lmBorderKX: el ? 1.02 : 0.99, _lmBorderKY: el ? 0.97 : 1.01
        });
        Object.assign(unit, { mapOffsetFixed: true, _lmSameFrame: false, fixX: s, fixY: -s, fix3x: 3.5, fix3y: -2.25, _lmKX: 1.003, _lmKY: 0.998,
            mapOffsetX: -7000, mapOffsetY: 7000, _lmServerType: 'agario' });
        const T = unit._lmXf();
        for (const v of [-6000, 0, 1000, 7071.5]) {
            xfN++;
            if (Math.abs(unit.getX(v) - fwd(v, 0, T)) > 1e-9 || Math.abs(unit.getY(v) - fwd(v, 1, T)) > 1e-9) xfBad++;
        }
    }
    check('#253 ROOT-A09-03: a unit\'s getX / getY equal its snapshot (lmXfFwd of _lmXf) in all 4 Rotate Map turns, on agar.io and on an Expanding Land main frame with a stale border scale (' + xfN + ' points)',
        xfN === 64 && xfBad === 0, xfBad + ' differ');
    /* 3. Rotate Map's reflection on an off-origin map: self-inverse for a cell and a point, a velocity changes sign */
    const C = cCtx['lmCoords'] as {
        reflectCell(c: Record<string, number>, fx: boolean, fy: boolean): void; reflectPoint(p: { x: number; y: number }, fx: boolean, fy: boolean): void;
        displayFlip(v: number, a: number): number; mapCircleClamp(lm: object, x: number, y: number, o: { x: number; y: number }): boolean;
    };
    let flipBad = 0;
    for (let vnr = 0; vnr < 4; vnr++) {
        LMc['vnr'] = vnr;
        const fx = vnr === 1 || vnr === 3, fy = vnr === 2 || vnr === 3;
        const cell: Record<string, number> = { x: 100, y: -200, targetX: 150, targetY: -250, oldX: 90, oldY: -190, startX: 80, startY: -180, _lmVX: 0.5, _lmVY: -0.25 };
        const before = JSON.stringify(cell);
        C.reflectCell(cell, fx, fy);
        const once = { ...cell };
        C.reflectCell(cell, fx, fy);
        const pt = { x: 4000.5, y: -8999 };
        C.reflectPoint(pt, fx, fy);
        const ptOk = pt.x === (fx ? 12000 - (4000.5 + 2000) : 4000.5) && pt.y === (fy ? 3000 - (-8999 + 9000) : -8999);
        const shown = [C.displayFlip(100, 0), C.displayFlip(-200, 1)];
        if (JSON.stringify(cell) !== before || !ptOk || once['x'] !== shown[0] || once['y'] !== shown[1] || once['_lmVX'] !== (fx ? -0.5 : 0.5) || once['_lmVY'] !== (fy ? 0.25 : -0.25)) flipBad++;
    }
    const on = { x: 0, y: 0 };
    LMc['mapMinX'] = -2000; LMc['mapMaxX'] = 12000; LMc['mapMinY'] = -9000; LMc['mapMaxY'] = 3000;
    const outside = C.mapCircleClamp(LMc, 20000, -3000, on), r = Math.hypot(on.x - 5000, on.y + 3000), inside = C.mapCircleClamp(LMc, 5000, -3000, { x: 0, y: 0 });
    check('#253 ROOT-A09-07 / A09-04: Rotate Map\'s reflection of a cell and a point in all 4 turns of an off-origin map is the drawn flip and self-inverse (a velocity only changes sign); the map circle keeps a pan point on it',
        flipBad === 0 && outside && Math.abs(r - 6000) < 1e-9 && on.y === -3000 && !inside, JSON.stringify({ flipBad, outside, r, on, inside }));
}
/* #266 FX-MB-09: a focus choice's 25 s grace runs on the monotonic clock: a wall clock set forward or back during
 * it neither ends it nor keeps it longer; the writers stamp with the same clock */
{
    let wall = 1.7e12, mono = 5000;
    const gctx: Record<string, unknown> = { console, Math, Number, String, Object, Array, Map, Set, WeakMap, Error, Date: { now: () => wall }, performance: { now: () => mono } };
    gctx['window'] = gctx;
    vm.createContext(gctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'multibox', 'mb-players.js'), 'utf8'), gctx);
    const grace = gctx['lmMbWantGrace'] as (p: unknown) => boolean;
    const stamp = typeof gctx['lmMbWantNow'] === 'function' ? (gctx['lmMbWantNow'] as () => number)() : wall;
    const u = { _lmWantFocusAt: stamp };
    wall += 3600000; mono += 1000;
    const forward = grace(u);
    wall -= 7200000; mono += 1000;
    const back = grace(u);
    mono += 24000;
    const over = grace(u);
    check('#266 FX-MB-09: a focus choice keeps its grace when the wall clock jumps an hour forward or back, and ends 25 s after the choice',
        forward && back && !over, JSON.stringify({ forward, back, over }));
}
/* #266 FX-MB-10-R01: the death menu latch's release listeners are one set per page: a second run of mb-players.js
 * (the registry is kept) adds none, and a press in the menu still ends the current latch */
{
    const added: Array<[string, unknown]> = [];
    const doc = { addEventListener(type: string, fn: unknown) { added.push([type, fn]); } };
    const gctx: Record<string, unknown> = { console, Math, Number, String, Object, Array, Map, Set, WeakMap, Error, Date, performance: { now: () => 1 }, document: doc, spects: [] };
    gctx['window'] = gctx;
    vm.createContext(gctx);
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'multibox', 'mb-players.js'), 'utf8');
    vm.runInContext(src, gctx);
    const reg1 = gctx['lmMbPlayers'] as { setDeathMenuAt(at: number): void };
    reg1.setDeathMenuAt(1000); reg1.setDeathMenuAt(1500);
    const first = added.length;
    vm.runInContext(src, gctx);
    const reg2 = gctx['lmMbPlayers'] as { setDeathMenuAt(at: number): void };
    reg2.setDeathMenuAt(2000);
    const fns = new Set(added.map((a) => a[1]));
    const types = added.map((a) => a[0]).sort().join();
    (added[0]![1] as (e: unknown) => void)({ target: { closest: () => ({}) } });
    check('#266 FX-MB-10-R01: one set of death-menu release listeners per page (a second run of mb-players.js adds none); a press in the menu ends the current latch',
        reg1 === reg2 && first === 5 && added.length === 5 && fns.size === 1 && types === 'focusin,input,keydown,mousedown,touchstart' && gctx['_lmMbDeathMenuAt'] === 0,
        JSON.stringify({ same: reg1 === reg2, first, total: added.length, fns: fns.size, latch: gctx['_lmMbDeathMenuAt'] }));
}
{
    /* #240 skin-box account badges: Facebook and Google keep only their left icon (no duplicate F / G letter next to it) */
    type El = { tagName: string; className: string; innerHTML: string; title: string; attrs: Record<string, string>; children: El[]; setAttribute(k: string, v: string): void; appendChild(c: El): void };
    const mkEl = (tag: string): El => ({
        tagName: tag.toUpperCase(), className: '', innerHTML: '', title: '', attrs: {}, children: [],
        setAttribute(k: string, v: string) { this.attrs[k] = v; },
        appendChild(c: El) { this.children.push(c); }
    });
    const badges: El[] = [mkEl('div'), mkEl('div'), mkEl('div'), mkEl('div'), mkEl('div'), mkEl('div')];
    const views = [
        { policy: 'acc', wantProvider: 'facebook', provider: 'facebook', state: 'signedIn', slot: 2, pending: false, anon: false, want: null, acc: null, wantId: 'f:1' },
        { policy: 'acc', wantProvider: 'google', provider: 'google', state: 'reauth', slot: 3, pending: false, anon: false, want: null, acc: null, wantId: 'g:2' },
        { policy: 'acc', wantProvider: 'discord', provider: 'discord', state: 'signedIn', slot: 1, pending: false, anon: false, want: null, acc: null, wantId: '' },
        { policy: 'guest', wantProvider: '', provider: '', state: 'inactive', slot: 54, pending: false, anon: false, want: null, acc: null, wantId: '' },
        { policy: 'guest', wantProvider: '', provider: '', state: 'guest', slot: 0, pending: false, anon: false, want: null, acc: null, wantId: '' },
        { policy: 'guest', wantProvider: '', provider: '', state: 'guest', slot: 0, pending: false, anon: false, want: null, acc: null, wantId: '' }
    ];
    const jq = (sel: unknown) => {
        if (sel === '#skins') return { length: 1 };
        const m = typeof sel === 'string' && /^#profile-(\d+)$/.exec(sel);
        if (m) {
            const b = badges[Number(m[1])];
            return {
                length: b ? 1 : 0,
                closest: () => b ? {
                    length: 1,
                    0: b,
                    find: (c: string) => c === '.lm-pacc' ? b.children.filter((x) => x.className.indexOf('lm-pacc') >= 0) : []
                } : { length: 0 }
            };
        }
        return { length: 0, closest: () => ({ length: 0 }) };
    };
    const app: Record<string, unknown> = {};
    const pCtx: Record<string, unknown> = {
        console, Math, Number, String, Object, Array,
        document: {
            getElementById: () => ({ id: 'lm-pacc-css' }),
            createElement: (t: string) => mkEl(t)
        },
        $: jq, ogario: {}, application: app,
        profiles: [
            { nick: 'P2', clanTag: '', skinURL: '', color: '' },
            { nick: 'P3', clanTag: '', skinURL: '', color: '' },
            { nick: 'P1', clanTag: '', skinURL: '', color: '' },
            { nick: 'Profile #4', clanTag: '', skinURL: '', color: '' },
            { nick: 'Profile #5', clanTag: '', skinURL: '', color: '' },
            { nick: 'Configured', clanTag: '', skinURL: 'https://example.com/s.png', color: '' }
        ],
        _lmMergeDescriptors: (t: Record<string, unknown>, s: Record<string, unknown>) => Object.assign(t, s),
        lmT: (k: string) => k === 'game2.pacc.guestShort' ? 'Guest' : k,
        _lmG1e: (s: string) => String(s),
        lmMbPaccGet: () => null,
        lmMbPaccView: (i: number) => views[i],
        lmMbPaccRealm: () => 'agario',
        lmMbPaccName: (_a: unknown, p: string) => p,
        lmMbPaccStateText: (st: string) => st
    };
    pCtx['window'] = pCtx;
    vm.createContext(pCtx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'app', 'app-profiles.js'), 'utf8'), pCtx);
    (app['_lmProfileAccBadges'] as () => void)();
    const htmls = badges.map((b) => (b.children[0] ? b.children[0].innerHTML : ''));
    const fbOk = htmls[0]!.includes('fa-facebook') && !htmls[0]!.includes('<span>F</span>');
    const ggOk = htmls[1]!.includes('fa-google') && !htmls[1]!.includes('<span>G</span>');
    const dcOk = htmls[2]!.includes('<span>D</span>') && !htmls[2]!.includes('fa-');
    const guOk = htmls[3]!.includes('<span>Guest</span>') && !htmls[3]!.includes('fa-');
    const emptyGuest = badges[4]!.children.length === 1 && badges[4]!.children[0]!.className.includes('lm-pacc-off') && htmls[4]!.includes('<span>Guest</span>');
    const configuredGrey = badges[5]!.children.length === 1 && badges[5]!.children[0]!.className.includes('lm-pacc-off') && htmls[5]!.includes('<span>Guest</span>');
    // Exercise every visible circle even when the slot resolver returns 0.
    const allProfiles = pCtx['profiles'] as Array<{ nick: string; clanTag: string; skinURL: string; color: string }>;
    while (allProfiles.length < 54) {
        const i = allProfiles.length;
        allProfiles.push({ nick: 'Profile #' + (i + 1), clanTag: '', skinURL: '', color: '' });
        badges.push(mkEl('div'));
        views.push({ ...views[4]! });
    }
    (app['_lmProfileAccBadges'] as () => void)();
    (app['_lmProfileAccBadges'] as () => void)();
    const allVisible = badges.length === 54 && badges.every((b, i) => b.children.length === 1 && b.children[0]!.attrs['data-lm-pacc'] === String(i));
    check('#240 / #290 every visible Agar.io profile has exactly one clickable account badge, including empty unassigned circles and P54',
        fbOk && ggOk && dcOk && guOk && emptyGuest && configuredGrey && allVisible, JSON.stringify({ htmls, emptyGuest, configuredGrey, allVisible }));
}
{
    // #290 review Finding 3: lmMbAccSessionState checks actual confirmed account & generation, never merely a ready player or reservation.
    const stCtx: Record<string, unknown> = {
        console, Math, Date, Number, String, Object, Array, JSON,
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        master: { context: 'google', accessToken: 'tok-next' },
        legendmod: { serverType: 'agario', isLegendWorld: false, _connectSeq: 2, loginConfirmed: true, accessTokenSent: true, _lmAuthSentSeq: 2, _lmAuthAccountId: 'g:p1sent', isSocketOpen: () => true },
        lmT: (k: string) => k, _lmG1e: (s: string) => String(s), toastr: null, LM: {},
        lmMbPlayers: {
            get(sl: number) { return sl === 2 ? u2 : null; },
            isCurrent(sp: unknown) { return sp === u2; }
        },
        lmMbPaccMainRetiringId: () => 'g:retiring',
        _lmDecodeJwtPayload: (t: unknown) => t === 'tok-next' ? { sub: 'next', exp: 9e9 } : null
    };
    const u2: Record<string, unknown> = {
        player: true, slotId: 2, connectionGeneration: 5, closedByUser: false,
        accessTokenSent: true, _lmAccId: 'g:real2', _lmAccIdGen: 5, _lmAccountReady: () => true
    };
    const aRetire = { id: 'g:retiring', provider: 'google', name: 'R', email: '', token: 'tR', exp: Date.now() + 9e5, used: 1, by: '', unit: null };
    const aNext = { id: 'g:next', provider: 'google', name: 'N', email: '', token: 'tN', exp: Date.now() + 9e5, used: 1, by: '', unit: null };
    const aP1Sent = { id: 'g:p1sent', provider: 'google', name: 'P1', email: '', token: 't1', exp: Date.now() + 9e5, used: 1, by: '', unit: null };
    const aWrongUnit = { id: 'g:wrong', provider: 'google', name: 'W', email: '', token: 'tW', exp: Date.now() + 9e5, used: 1, by: '', unit: u2 };
    const aReal2 = { id: 'g:real2', provider: 'google', name: 'Real2', email: '', token: 't2', exp: Date.now() + 9e5, used: 1, by: '', unit: u2 };
    stCtx['localStorage'] = { getItem: (k: string) => k === 'lmMbAccounts' ? JSON.stringify([aRetire, aNext, aP1Sent, aWrongUnit, aReal2]) : null, setItem() {}, removeItem() {} };
    stCtx['window'] = stCtx;
    vm.createContext(stCtx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'spect', 'mb-login.js'), 'utf8'), stCtx);
    const sessOf = stCtx['lmMbAccSessionState'] as (a: unknown, u?: unknown) => string;
    const byId = stCtx['lmMbAccById'] as (id: string) => { unit?: unknown } | null;
    const p1SentOk = sessOf(byId('g:p1sent')) === 'confirmed';
    const retireNotGreen = sessOf(byId('g:retiring')) === 'inactive';
    const nextNotGreen = sessOf(byId('g:next')) === 'inactive';
    const wrongRefNotGreen = sessOf(byId('g:wrong')) === 'inactive';
    const real2Ok = sessOf(byId('g:real2')) === 'confirmed';
    u2['_lmAccIdGen'] = 4; // stale generation mismatch
    const staleGenNotGreen = sessOf(byId('g:real2')) === 'inactive';
    // The target's own reservation is Connecting, not Free/Expired.
    u2['accessTokenSent'] = false;
    u2['_lmPaccGen'] = 5;
    const pending = byId('g:real2');
    if (pending) pending.unit = u2;
    const ownPending = sessOf(pending, u2) === 'connecting';
    u2['_lmPaccGen'] = 4;
    const stalePending = sessOf(pending, u2) === 'inactive';
    check('#290 R2-05: own current pending reservation is Connecting; stale generation is not', ownPending && stalePending);
    check('#290 review Finding 3: lmMbAccSessionState never shows false green for retiring/pending P1 identities, stale unit generations, or mismatching reservations',
        p1SentOk && retireNotGreen && nextNotGreen && wrongRefNotGreen && real2Ok && staleGenNotGreen,
        JSON.stringify({ p1SentOk, retireNotGreen, nextNotGreen, wrongRefNotGreen, real2Ok, staleGenNotGreen }));

    // #290 review Findings 1 & 6: real .lm-pacc click handler enforces secondary eligibility (excludes occupied accounts, disables preserved conflicting assignment), EL P1 compatibility, and integrated expired reauth.
    type MockMenuEl = {
        tag: string; cls: string[]; attrs: Record<string, string>; txt: string; props: Record<string, unknown>;
        children: MockMenuEl[]; handlers: Record<string, Array<(e?: unknown) => void>>;
        find(sel: string): MockMenuEl[]; css(): MockMenuEl; text(s?: string): unknown; toggleClass(c: string, on: boolean): MockMenuEl;
        attr(k: string, v?: string): unknown; prop(k: string, v?: unknown): unknown; addClass(c: string): MockMenuEl;
        appendTo(p: MockMenuEl): MockMenuEl; append(c: MockMenuEl): MockMenuEl; empty(): MockMenuEl; remove(): MockMenuEl;
        on(ev: string, fn: (e?: unknown) => void): MockMenuEl; closest(): { length: number };
        getBoundingClientRect(): { left: number; bottom: number }; outerWidth(): number; outerHeight(): number;
        focus(): void; length: number; 0?: MockMenuEl;
    };
    const mkMenuEl = (tag = 'div'): MockMenuEl => {
        const el: MockMenuEl = {
            tag, cls: [], attrs: {}, txt: '', props: {}, children: [], handlers: {}, length: 1,
            find(sel: string) {
                const hit = sel === 'button' ? el.children.filter((c) => c.tag === 'button') : el.children.filter((c) => c.cls.includes(sel.replace(/^\./, '')));
                return Object.assign(hit, { css: () => el, remove: () => el }) as unknown as MockMenuEl[];
            },
            css() { return el; },
            text(s?: string) { if (s === undefined) return el.txt + el.children.map((c) => c.text() as string).join(''); el.txt = String(s); return el; },
            toggleClass(c: string, on: boolean) { if (on && !el.cls.includes(c)) el.cls.push(c); if (!on) el.cls = el.cls.filter((x) => x !== c); return el; },
            attr(k: string, v?: string) { if (v === undefined) return el.attrs[k]; el.attrs[k] = String(v); return el; },
            prop(k: string, v?: unknown) { if (v === undefined) return el.props[k]; el.props[k] = v; return el; },
            addClass(c: string) { for (const k of c.split(/\s+/)) if (k && !el.cls.includes(k)) el.cls.push(k); return el; },
            appendTo(p: MockMenuEl) { p.children.push(el); return el; },
            append(c: MockMenuEl) { el.children.push(c); return el; },
            empty() { el.children.length = 0; return el; },
            remove() { return el; },
            on(ev: string, fn: (e?: unknown) => void) { (el.handlers[ev] = el.handlers[ev] || []).push(fn); return el; },
            closest() { return { length: 0 }; },
            getBoundingClientRect() { return { left: 10, bottom: 20 }; },
            outerWidth() { return 180; }, outerHeight() { return 120; }, focus() {}
        };
        el[0] = el;
        return el;
    };
    const uiSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'app', 'app-ui-bindings.js'), 'utf8');
    const clickBlock = /\$\(document\)\.on\('click', '#skins \.lm-pacc',[\s\S]*?\n\s*\}\);\n\s*\$\(document\)\.on\("click", "#prev-profile"/.exec(uiSrc);
    let badgeHandler: ((this: Record<string, unknown>, ev: unknown) => void) | null = null;
    const bodyBox = mkMenuEl('body');
    let mView: Record<string, unknown> = {}, mBinds: Record<number, { k: string; id?: string } | null> = {};
    let mAccs: Array<{ id: string; provider: string; name: string; failAt?: number }> = [];
    let mUsers: Record<string, string> = {}, mSess: Record<string, string> = {};
    const addChoices: Array<(() => boolean) | undefined> = [];
    const addCalls: Array<[string, string | undefined]> = [], setCalls: Array<[number, unknown]> = [], p1SetCalls: string[] = [];
    const mLm: Record<string, unknown> = { serverType: 'agario', isLegendWorld: false };
    const mJq = (sel: unknown) => {
        if (sel === 'body') return bodyBox;
        if (sel === '.lm-pacc-menu') return Object.assign(mkMenuEl('div'), { remove() { bodyBox.children = []; } });
        if (typeof sel === 'object' && sel !== null) {
            if (sel === menuCtx['document']) {
                return {
                    on(_ev: string, a: unknown, b?: unknown) {
                        if (typeof a === 'string' && a === '#skins .lm-pacc' && typeof b === 'function') badgeHandler = b as (this: Record<string, unknown>, ev: unknown) => void;
                        return this;
                    },
                    off() { return this; }
                };
            }
            return Object.assign(mkMenuEl('div'), { closest: () => ({ length: 1 }) });
        }
        if (typeof sel === 'string' && sel.startsWith('<')) return mkMenuEl((/^<([a-z]+)/i.exec(sel) || ['', 'div'])[1]!.toLowerCase());
        return mkMenuEl('div');
    };
    const menuCtx: Record<string, unknown> = {
        JSON, Math, Number, String, Object, Array, Date, parseInt,
        document: { documentElement: { clientWidth: 1024, clientHeight: 768 }, getElementById: () => null },
        $: mJq, legendmod: mLm, LM: {}, LMWinStack: null,
        profiles: [{ nick: 'Main', clanTag: '', skinURL: 'u1' }, { nick: 'Sec', clanTag: '', skinURL: 'u2' }],
        lmT: (k: string, a?: unknown[]) => a && a.length ? k + ':' + a.join(',') : k,
        _lmG1tag: (a: string, b: string) => a + ':' + b,
        toastr: { warning() {} },
        lmMbPaccView: () => mView,
        lmMbPaccRealm: () => ['agario', 'expandingland', 'deltio'].includes(String(mLm['serverType'])) ? mLm['serverType'] : 'none',
        lmMbPaccGet: (i: number) => mBinds[i] || null,
        lmMbPaccSet: (i: number, v: unknown) => { setCalls.push([i, v]); mBinds[i] = v as { k: string; id?: string } | null; return true; },
        lmMbPaccMainSet: (m: string) => { p1SetCalls.push(m); return true; },
        lmMbAccList: () => mAccs,
        lmMbAccUser: (a: { id: string }) => mUsers[a.id] || '',
        lmMbAccSessionState: (a: { id: string }) => mSess[a.id] || 'inactive',
        lmMbAccValid: () => true,
        lmMbAccAdd: (p: string, id?: string, onChoice?: () => boolean) => { addCalls.push([p, id]); addChoices.push(onChoice); return true; },
        lmMbPaccName: (a: { name?: string } | null, p: string) => a && a.name ? a.name : p,
        lmMbPaccStateText: (s: string) => s
    };
    menuCtx['window'] = menuCtx;
    vm.createContext(menuCtx);
    vm.runInContext(
        'var paccMenuEpoch = 0, closeMbSlotMenu = function(){}, closeAccMenu = function(){ $(".lm-pacc-menu").remove(); };\n' +
        (clickBlock ? clickBlock[0] : '').replace(/\n\s*\$\(document\)\.on\("click", "#prev-profile"$/, ''),
        menuCtx
    );
    const openMenu = (idx: number) => {
        bodyBox.children = [];
        badgeHandler!.call({ getAttribute: (k: string) => k === 'data-lm-pacc' ? String(idx) : '', getBoundingClientRect: () => ({ left: 10, bottom: 20 }), isConnected: true, focus() {}, click() { openMenu(idx); } }, { preventDefault() {}, stopPropagation() {} });
        return bodyBox.children[0] ? bodyBox.children[0].children.filter((c) => c.tag === 'button') : [];
    };
    mAccs = [
        { id: 'g:p1', provider: 'google', name: 'P1Acc' },
        { id: 'g:p3', provider: 'google', name: 'HideDup' },
        { id: 'g:eligHideDup', provider: 'google', name: 'HideDup' },
        { id: 'g:free1', provider: 'google', name: 'SameG' },
        { id: 'g:free2', provider: 'google', name: 'SameG', failAt: 10 }
    ];
    mUsers = { 'g:p1': 'P1', 'g:p3': 'P3' };
    mSess = { 'g:p1': 'confirmed', 'g:p3': 'confirmed', 'g:eligHideDup': 'inactive', 'g:free1': 'inactive', 'g:free2': 'failed' };
    mBinds = { 0: { k: 'acc', id: 'g:free1' }, 1: { k: 'acc', id: 'g:p1' } };
    mView = { slot: 1, policy: 'auto', state: 'signedIn', provider: 'google', pending: false, anon: false, unit: null, wantId: '', wantProvider: '' };
    const p1Btns = openMenu(0), p1Texts = p1Btns.map((b) => String(b.text()));
    if (p1Btns[1]?.handlers['click']?.[0]) p1Btns[1].handlers['click'][0]({ preventDefault() {}, stopPropagation() {} });
    mView = { slot: 1, policy: 'auto', state: 'reauth', provider: 'google', pending: false, anon: false, unit: null, wantId: '', wantProvider: '' };
    const p1FailedBtns = openMenu(0);
    check('#290 R3-04: P1 Automatic known failure is red and Guest remains grey',
        p1FailedBtns[0]?.cls.includes('lm-pacc-bad') && p1FailedBtns[1]?.cls.includes('lm-pacc-off'));
    // Merely opening an expired secondary account menu must not start provider authentication.
    menuCtx['lmMbPaccNeedsClick'] = () => true;
    mView = { slot: 2, policy: 'acc', state: 'reauth', pending: false, anon: false, unit: { connectionGeneration: 1 }, wantId: 'g:free2', wantProvider: 'google' };
    const beforeOpen = addCalls.length;
    openMenu(1);
    check('#290: browsing an expired account menu does not start reauthentication', addCalls.length === beforeOpen);
    menuCtx['lmMbPaccNeedsClick'] = () => false;
    mView = { slot: 2, policy: 'acc', state: 'held', held: 'inUse', pending: false, anon: false, unit: { connectionGeneration: 1 }, wantId: 'g:p1', wantProvider: 'google' };
    const p2Btns = openMenu(1), p2Texts = p2Btns.map((b) => String(b.text()));
    const p1BoundBtn = p2Btns.find((b) => String(b.text()).indexOf('P1Acc') >= 0);
    if (p1BoundBtn?.handlers['click']?.[0]) p1BoundBtn.handlers['click'][0]({ preventDefault() {}, stopPropagation() {} });
    const addBefore = addCalls.length;
    const p2ExpiredBtn = openMenu(1).find((b) => String(b.text()).indexOf('SameG (2)') >= 0);
    if (p2ExpiredBtn?.handlers['click']?.[0]) p2ExpiredBtn.handlers['click'][0]({ preventDefault() {}, stopPropagation() {} });
    const confirmReauthBtn = bodyBox.children[0]?.children.find((c) => c.tag === 'button' && String(c.text()).indexOf('game2.pacc.confirmYes') >= 0);
    if (confirmReauthBtn?.handlers['click']?.[0]) confirmReauthBtn.handlers['click'][0]({ preventDefault() {}, stopPropagation() {} });
    const savedAfterReauth = setCalls.length;
    mView = { ...mView, wantId: 'g:free2' };
    const reopen = addChoices.at(-1);
    const reopened = !!reopen && reopen();
    const reopenedRows = bodyBox.children[0]?.children.filter(c => c.tag === 'button') || [];
    const reopenedOccupied = reopenedRows.find(c => String(c.text()).includes('game2.mbAcc.inUse:P3'));
    const staleReopen = !!reopen && !reopen();
    check('#290 provider mismatch reopens the original menu, shows occupied identity and does not change binding; stale callback cannot reopen it again',
        reopened && staleReopen && !!reopenedOccupied && setCalls.length === savedAfterReauth);
    mLm['serverType'] = 'expandingland'; mView = { slot: 1, policy: 'auto', state: 'signedIn', provider: 'discord', pending: false, anon: false, unit: null, wantId: '', wantProvider: '' };
    const elP1Btns = openMenu(0);
    const elNativeOnly = elP1Btns.length === 1 && String(elP1Btns[0]!.text()).includes('game2.pacc.auto') &&
        bodyBox.children[0]!.children.some((c) => c.tag === 'div' && String(c.text()).includes('game2.pacc.elGame'));
    const priorCalls = [p1SetCalls.length, setCalls.length, addCalls.length].join();
    const ev = { preventDefault() {}, stopPropagation() {} };
    const types = ['agario', 'expandingland', 'deltio', 'private'];
    let transitionsOk = true;
    for (const from of types) for (const to of types) {
        if (from === to) continue;
        mLm['serverType'] = from;
        mView = { slot: 1, policy: 'auto', state: 'inactive', provider: from === 'private' ? '' : 'google', pending: false, anon: false, unit: null, wantId: '', wantProvider: '' };
        const before = openMenu(0);
        const expected = from === 'agario' ? 2 : from === 'private' ? 0 : 1;
        transitionsOk = transitionsOk && before.length === expected;
        mLm['serverType'] = to;
        before.forEach(b => b.handlers['click']?.[0]?.(ev));
        const after = openMenu(0);
        transitionsOk = transitionsOk && after.length === (to === 'agario' ? 2 : to === 'private' ? 0 : 1);
    }
    mView = { slot: 2, policy: 'guest', state: 'guest', provider: '', pending: false, anon: false, unit: { connectionGeneration: 1 }, wantId: '', wantProvider: '' };
    mLm['serverType'] = 'deltio';
    const deltaP2 = openMenu(1);
    mLm['serverType'] = 'expandingland';
    const elP2 = openMenu(1);
    mLm['serverType'] = 'private';
    const privateP2 = openMenu(1);
    check('#290 R5: all directed realm transitions close out stale actions; native secondary controls are limited and no-login servers have no account menu',
        transitionsOk && priorCalls === [p1SetCalls.length, setCalls.length, addCalls.length].join() &&
        deltaP2.length === 1 && String(deltaP2[0]!.text()).includes('lmx.dh.title') &&
        elP2.length === 1 && elP2[0]!.props['disabled'] === true && privateP2.length === 0);
    mLm['serverType'] = 'expandingland';
    const p1Ok = !!badgeHandler && p1Btns.length === 2 && p1Texts[0]!.indexOf('game2.pacc.auto') >= 0 && p1Texts[1]!.indexOf('game2.pacc.guest') >= 0 && p1SetCalls.join() === 'guest';
    const p2Ok = !p2Texts.some((t) => /game2\.pacc\.auto|game2\.pacc\.view|game2\.pacc\.reauth\b/.test(t)) &&
        p2Texts.some((t) => t.includes('HideDup (1)') && t.includes('game2.mbAcc.inUse:P3')) && p2Texts.some(t => t.includes('HideDup (2)')) &&
        !!p1BoundBtn && p1BoundBtn.props['disabled'] !== true && addBefore === 0 &&
        p2Texts.some((t) => t.indexOf('SameG (1)') >= 0) && p2Texts.some((t) => t.indexOf('SameG (2)') >= 0) &&
        addCalls.length === 1 && addCalls[0]![0] === 'google' && addCalls[0]![1] === 'g:free2';
    const elOk = elNativeOnly;
    check('#290 review Findings 1 & 6: real badge menu includes occupied accounts with their owning slot, keeps current binding distinct, deduplicates names, triggers expired reauth cleanly, and shows EL P1 native Automatic',
        p1Ok && p2Ok && elOk, JSON.stringify({ p1Texts, p2Texts, p1Disabled: p1BoundBtn?.props['disabled'], addCalls, elP1Count: elP1Btns.length }));

    // #290: the actual badge click handler can configure an unopened assigned profile.
    mLm['serverType'] = 'agario';
    mView = { slot: 54, policy: 'guest', state: 'inactive', provider: '', pending: false, anon: false, unit: null, wantId: '', wantProvider: '' };
    mBinds[1] = null;
    const beforeDormant = [setCalls.length, p1SetCalls.length, addCalls.length];
    const dormantBtns = openMenu(1);
    const dormantChoice = dormantBtns.find(b => String(b.text()).includes('SameG (1)'));
    dormantChoice?.handlers['click']?.[0]?.(ev);
    const dormantConfirm = bodyBox.children[0]?.children.find(c => c.tag === 'button' && String(c.text()).includes('game2.pacc.confirmYes'));
    dormantConfirm?.handlers['click']?.[0]?.(ev);
    check('#290 inactive P54 badge menu: secondary account choice saved without selecting P1 or initiating provider login',
        !!dormantChoice && !!dormantConfirm && !dormantBtns.some(b => String(b.text()).includes('game2.pacc.auto')) &&
        setCalls.length === beforeDormant[0]! + 1 && setCalls.at(-1)?.[0] === 1 &&
        JSON.stringify(setCalls.at(-1)?.[1]) === '{"k":"acc","id":"g:free1"}' &&
        p1SetCalls.length === beforeDormant[1] && addCalls.length === beforeDormant[2]);
    // Empty unassigned circles must also be configurable without P1 promotion.
    mView = { slot: 0, policy: 'guest', state: 'guest', provider: '', pending: false, anon: false, unit: null, wantId: '', wantProvider: '' };
    mBinds[1] = null;
    const beforeUnassigned = [setCalls.length, p1SetCalls.length, addCalls.length];
    const unassignedBtns = openMenu(1);
    const unassignedChoice = unassignedBtns.find(b => String(b.text()).includes('SameG (1)'));
    unassignedChoice?.handlers['click']?.[0]?.(ev);
    check('#290 empty unassigned profile badge: saves secondary choice directly without P1 changes or provider initiation',
        !!unassignedChoice && !unassignedBtns.some(b => String(b.text()).includes('game2.pacc.auto')) &&
        setCalls.length === beforeUnassigned[0]! + 1 && setCalls.at(-1)?.[0] === 1 &&
        JSON.stringify(setCalls.at(-1)?.[1]) === '{"k":"acc","id":"g:free1"}' &&
        p1SetCalls.length === beforeUnassigned[1] && addCalls.length === beforeUnassigned[2]);
    const occupiedBefore = [setCalls.length, p1SetCalls.length, addCalls.length];
    const occupiedChoice = openMenu(1).find(b => String(b.text()).includes('game2.mbAcc.inUse:P3'));
    occupiedChoice?.handlers['click']?.[0]?.(ev);
    check('#290 same occupied account can be saved on an inactive profile without starting provider login or modifying P1',
        !!occupiedChoice && occupiedChoice.props['disabled'] !== true && setCalls.length === occupiedBefore[0]! + 1 &&
        JSON.stringify(setCalls.at(-1)?.[1]) === '{"k":"acc","id":"g:p3"}' && p1SetCalls.length === occupiedBefore[1] && addCalls.length === occupiedBefore[2]);
    // #290 review Finding 4: Profiles tab (#profile) exposes P1/P2+ switcher via LM.profile.inspect without mutating P1 wallet or adding solo clutter.
    type ProfDom = {
        id: string; innerHTML: string; title?: string; attrs: Record<string, string>; cls: Set<string>;
        parentNode: ProfDom | null; children: ProfDom[]; firstChild: ProfDom | null;
        listeners: Record<string, Array<(e: unknown) => void>>;
        setAttribute(k: string, v: string): void; getAttribute(k: string): string | null;
        removeAttribute(k: string): void; hasAttribute(k: string): boolean;
        appendChild(c: ProfDom): ProfDom; insertBefore(c: ProfDom, ref: ProfDom | null): ProfDom; removeChild(c: ProfDom): ProfDom;
        addEventListener(ev: string, fn: (e: unknown) => void): void; closest(s: string): ProfDom | null;
    };
    const mkProfDom = (id = ''): ProfDom => {
        const el: ProfDom = {
            id, innerHTML: '', attrs: {}, cls: new Set<string>(), parentNode: null, children: [],
            get firstChild() { return el.children[0] || null; },
            listeners: {},
            setAttribute(k: string, v: string) { el.attrs[k] = String(v); if (k === 'id') el.id = String(v); },
            getAttribute(k: string) { return Object.prototype.hasOwnProperty.call(el.attrs, k) ? el.attrs[k]! : null; },
            removeAttribute(k: string) { delete el.attrs[k]; },
            hasAttribute(k: string) { return Object.prototype.hasOwnProperty.call(el.attrs, k); },
            appendChild(c: ProfDom) { c.parentNode = el; el.children.push(c); return c; },
            insertBefore(c: ProfDom, ref: ProfDom | null) { c.parentNode = el; const at = ref ? el.children.indexOf(ref) : -1; if (at >= 0) el.children.splice(at, 0, c); else el.children.unshift(c); return c; },
            removeChild(c: ProfDom) { const i = el.children.indexOf(c); if (i >= 0) el.children.splice(i, 1); c.parentNode = null; return c; },
            addEventListener(ev: string, fn: (e: unknown) => void) { (el.listeners[ev] = el.listeners[ev] || []).push(fn); },
            closest(s: string) {
                const key = s.replace(/^\[|\]$/g, '');
                return Object.prototype.hasOwnProperty.call(el.attrs, key) ? el : null;
            }
        };
        return el;
    };
    const profTab = mkProfDom('profile'), headTag = mkProfDom('head'), panelShop = mkProfDom('panel1');
    profTab.appendChild(panelShop);
    class FakeEl {}
    Object.assign(panelShop, { classList: { contains: (c: string) => panelShop.cls.has(c), add: (c: string) => panelShop.cls.add(c), remove: (c: string) => panelShop.cls.delete(c) } });
    const profDoc = {
        head: headTag, documentElement: headTag,
        addEventListener() {},
        getElementById: (id: string) => id === 'profile' ? profTab : id === 'lm-pview' ? profTab.children.find((c) => c.id === 'lm-pview') || null : id === 'lm-pview-css' ? { id } : null,
        createElement: (t: string) => Object.assign(mkProfDom(), { tagName: t.toUpperCase() })
    };
    let mbOpen = false;
    const p2Unit = { slotId: 2, _lmEconomy: { coins: 777, dna: 42 } };
    const evHooks: Record<string, Array<() => void>> = {};
    const psCtx: Record<string, unknown> = {
        Number, String, Object, Array, JSON, Math, isFinite,
        document: profDoc, Element: FakeEl,
        $: Object.assign((sel: unknown) => {
            if (sel === '#profile > *:not(#lm-pview):not(style):not(script)') {
                const list = profTab.children.filter((c) => c.id !== 'lm-pview');
                return { each(fn: (this: ProfDom) => void) { for (const x of list) fn.call(x); } };
            }
            return { length: 0, ready() {}, off() { return this; }, on() { return this; } };
        }, { contains: () => false }),
        LM: { auth: {}, profile: {}, utils: { escapeHtml: (s: unknown) => String(s) } },
        application: { selectedProfile: 0 },
        profiles: [{ nick: 'Main', clanTag: '', skinURL: '' }, { nick: 'Alt', clanTag: '', skinURL: '' }],
        lmMbPlayers: { get: (sl: number) => mbOpen && sl === 2 ? p2Unit : null },
        lmMbProfileIdx: (u: { slotId?: number }) => u && u.slotId === 2 ? 1 : 0,
        lmMbPaccView: (i: number) => i === 1 ? { policy: 'acc', slot: 2, state: 'signedIn', acc: { id: 'g:2', name: 'Two' }, want: { id: 'g:2' }, wantId: 'g:2', wantProvider: 'google', provider: 'google', unit: p2Unit, pending: false, anon: false } : null,
        lmMbPaccName: (a: { name?: string } | null) => a && a.name || '',
        lmMbPaccStateText: (s: string) => s,
        lmT: (k: string) => k,
        LMEvents: { on(ev: string, fn: () => void) { (evHooks[ev] = evHooks[ev] || []).push(fn); } },
        lmUtil: { lsGet: () => '0' },
        _lmUR: String, _lmUE: String
    };
    psCtx['window'] = psCtx;
    vm.createContext(psCtx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'modules', 'profile', 'profile-sync.js'), 'utf8'), psCtx);
    const profApi = (psCtx['LM'] as { profile: { viewApply(): void; inspect(i: number | null): void } }).profile;
    profApi.viewApply();
    const soloNoBar = !profDoc.getElementById('lm-pview');
    mbOpen = true;
    for (const fn of evHooks['playerAdded'] || []) fn();
    const barEl = profDoc.getElementById('lm-pview') as ProfDom | null;
    const mbHasSwitcher = !!barEl && barEl.innerHTML.indexOf('data-lm-pview-slot="1"') >= 0 && barEl.innerHTML.indexOf('data-lm-pview-slot="2"') >= 0 && !panelShop.hasAttribute('inert');
    profApi.inspect(1);
    const p2Inspected = !!barEl && barEl.innerHTML.indexOf('777') >= 0 && barEl.innerHTML.indexOf('42') >= 0 && panelShop.hasAttribute('inert');
    profApi.inspect(null);
    const p1Restored = !!barEl && !panelShop.hasAttribute('inert') && barEl.innerHTML.indexOf('777') === -1;
    check('#290 review Finding 4: Profiles tab shows P1/P2+ switcher when Multibox units are open (zero solo clutter), inspects P2 wallet read-only while keeping P1 panels inert, and restores P1 cleanly',
        soloNoBar && mbHasSwitcher && p2Inspected && p1Restored,
        JSON.stringify({ soloNoBar, mbHasSwitcher, p2Inspected, p1Restored }));
}
{
    const camSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'multibox', 'mb-camera-hud.js'), 'utf8');
    const ringFnSrc = block(camSrc, 'function lmMultiboxRing(');
    let ringPlayer = 1;
    let controlled = 1;
    const rLm = { multiBoxPlayerExists: true };
    const rMap: { cellStrokePlayer: boolean } = { cellStrokePlayer: false };
    const slotColors: Record<number, string> = { 1: '#FF2FD6', 2: '#00E5FF', 3: '#A855F7' };
    const rCtx: Record<string, unknown> = {
        Math, Number,
        legendmod: rLm,
        defaultmapsettings: rMap,
        defaultSettings: { mbRingWidth: 6 },
        LM_MB_RING_SIZE: 6,
        LM_MB_RING_MIN_SCREEN_PX: 2,
        _lmMbRingOut: { player: 0, color: '', width: 0 },
        lmMultiboxRingPlayer: () => ringPlayer,
        lmMultiboxControlledPlayer: () => controlled,
        lmMbSlotColor: (slot: number) => slotColors[slot] || ''
    };
    rCtx['window'] = rCtx;
    vm.createContext(rCtx);
    vm.runInContext((ringFnSrc || '') + '\nfunction callRing(r, s) { var o = lmMultiboxRing({}, r, s); return o ? { player: o.player, color: o.color, width: o.width } : null; }', rCtx);
    const callRing = rCtx['callRing'] as (r: number, s: number) => { player: number; color: string; width: number } | null;
    const offSolo = callRing(80, 1);
    ringPlayer = 2; controlled = 2;
    const offMb = callRing(80, 1);
    rMap.cellStrokePlayer = true;
    ringPlayer = 1; controlled = 1;
    const onSoloP1 = callRing(80, 1);
    ringPlayer = 1; controlled = 2;
    const onMbInactiveP1 = callRing(80, 1);
    ringPlayer = 2; controlled = 2;
    const onMbActiveP2 = callRing(80, 1);
    check('Retired Own cell outline never draws, even with legacy settings enabled or active Multibox slots',
        !!ringFnSrc && [offSolo, offMb, onSoloP1, onMbInactiveP1, onMbActiveP2].every(v => v === null),
        JSON.stringify({ offSolo, offMb, onSoloP1, onMbInactiveP1, onMbActiveP2 }));
}

groups.done();
console.log(failed ? failed + ' failed' : 'all multiboxSwap checks passed');
process.exit(failed ? 1 : 0);
