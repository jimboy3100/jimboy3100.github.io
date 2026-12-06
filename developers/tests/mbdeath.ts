/* Multibox with the main player dead or paused, with the real code cut out of ogario/ogario.v4.js
 * (updateCells death handling, onPlayerDeath's switch, multiboxchange / multiboxswap, LM.sendPosition,
 * the main socket's opcode 17, getMultiboxFrame) and ogario/spect.js (respawn).
 * - The main player dies while the unit is dead too: the death menu, no spawn of the dead unit
 *   (multiboxswap hid the menu and spawned it, also with "Background auto-respawn" off).
 * - Pause with the focus on the unit: the main player holds too (it kept its keep-moving offset).
 * - Opcode 17 with no multibox frame (both players dead, spectating, "View on middle of both"):
 *   the camera follows the server's view (it stayed frozen).
 * - A unit that dies and respawns on the same socket while the main player is dead takes the
 *   focus again (terminate, beforecalculation) and hides the death menu shown when it died (not one the player uses or opened
 *   by hand, and the auto-respawn's delayed menu is cancelled); with the main player alive it
 *   does not. A dead unit's score, mass and split / eat numbers are 0, the next life shows its own score.
 * - The whole spect.js: a unit's split / eat numbers equal the main player's (recalculatePlayerMass)
 *   for one mass; the opcode 87 token is sent only on the socket that asked (not after a reconnect).
 * - 1 to 6 playing clients x Full Map off / on (lib/mbplayers.js): deaths, focus, switch keys,
 *   profiles, enabling, Add Player (section 5); the player calls (enable, add, remove, select) against
 *   the Multibox 2.0 cases: six at most with the slot being made, remove / reuse a slot, stale epochs,
 *   the login slot, P1 dying while P4 plays, a reconnect while P5 plays, the last death's menu (5b);
 *   a player chosen while a unit's first spawn is held (spect.js _lmSpawnHold) keeps the focus when
 *   it goes through, with no choice the unit takes it (5b); a hold that ran out unverified gives
 *   no focus until the place is known; an extra player of Add Player never takes it at its spawn.
 * - "Auto-switch focus after death" on: the next living player after the dead one in slot order
 *   (P1 included), off: the death moves no focus; a removed / disconnected one still hands it on;
 *   the death menu only when nothing of ours lives, whatever the setting (sections 1 and 5b).
 *   lmMbPlayers.attach refuses a slot taken, a stale slotEpoch, a source registered; addBox's refusals
 *   (six players, a unit being made, attach refusing the unit made, a server change meanwhile) give
 *   null and leave the registry as it was; a Spect constructor that throws rolls the reservation back.
 * - A spectator with its active flag set is no living player (lmMbAlive): never focused, and the
 *   last unit's death still shows the menu.
 * - The input state at the end of a life (section 9): the controlled unit's death, lost socket,
 *   removal, Multibox off or a server change ends its Pause, permanent feed, aim lock and phone
 *   Feed, nothing reaches the next player; a background player's end leaves them.
 * node developers/tests/mbdeath.js [ogario.v4.js] [spect.js] */
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import sourcePaths = require('./lib/source-paths');
import testHelpers = require('./lib/test-helpers');
import LCW = require('./lib/lifecycle-cover');
import MB = require('./lib/mbplayers');
import differential = require('./lib/differential');

const _lmReadSource = sourcePaths.readSource;
const _lmResolvePath = sourcePaths.resolvePath;
const { braceBlock: block, advanceClock } = testHelpers;
/* every context's unit machine at the end: no illegal step, no drift (lib/lifecycle-cover.js watch) */
LCW.watch();
const root = path.join(__dirname, '..', '..');
const read = (p: string): string => _lmReadSource(p).replace(/\r\n/g, '\n');
const v4 = read(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js')));
const sp = read(process.argv[3] || _lmResolvePath('ogario/' + ('spect.js')));
let failed = 0;
/* the unit chosen that waits to take the focus (lmMbPendingUnit); 'none' in a file without it */
const pendOf = (c: Record<string, unknown>): unknown => (typeof c.lmMbPendingUnit === 'function' ? (c.lmMbPendingUnit as () => unknown)() : 'none');
const check = (name: string, ok: unknown, info?: unknown): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + String(info) + ']'));
    if (!ok) failed++;
};
const noop = (): void => { };
/* "Inactive players" (mbInactive): the one rule of the inactive main player and units */
const inactiveRules = [block(v4, 'function lmMbInactiveMoves() {'), block(v4, 'function lmMbInactiveMode() {')];
if (inactiveRules.some((r) => !r)) { console.log('FAIL lmMbInactiveMoves / lmMbInactiveMode not found'); process.exit(1); }
const inactiveRule = inactiveRules.join('\n');

/* 1. death of the main player: updateCells (all other servers) after onPlayerDeath's switch */
const a = v4.indexOf('/* LMEvents: hooks'), b = v4.indexOf('window.OgVer', a);
const respawn = ['    respawn() {', '    _lmElInitialPending(now) {', '    _lmSpawnReady() {', '    _lmSpawn(kind) {', '    _lmSpawnWait(now) {', '    _lmPendBound() {', '    _lmCancelAutoResp() {', '    _lmSelectionObsolete() {', '    _lmCancelSelectionResp() {',
    '    _lmSpawnOk(kind) {', '    _lmRecovered() {', '    _lmArmAutoResp(delay, kind) {', '    _lmManualPend() {', '    _lmFocusDrop() {',
    '    _lmUnitSync(why) {', '    _lmFocusTo(target, why) {'].map((m) => block(sp, m)).join('\n');
/* the lifecycle write and the automatic focus change of the unit (spect.js), for the cut classes below */
const unitSyncFns = ['    _lmUnitSync(why) {', '    _lmFocusTo(target, why) {'].map((m) => block(sp, m)).join('\n');
const appMethods = ['        multiboxchange() {', '        multiboxswap() {'].map((m) => block(v4, m));
const deathSwitch = block(v4, "if ((defaultmapsettings.mbSwitchAfterDeath || (typeof lmMbSteersLiving === 'function' && lmMbSteersLiving())) && typeof spects !== 'undefined' && spects && spects.length > 0) {");
const k = v4.indexOf('ALL OTHER SERVERS');
const ucElse = k < 0 ? null : block(v4, 'else {', k);
const isElClient = block(v4, 'function _isExpandingLandClient(');
const idxFilter = block(v4, '    function lmIdxFilter(');
/* the world reset the death switch empties the main connection's world through (world-session.js, scope 'main-only') */
const worldReset = block(v4, '        _lmWorldReset(scope, why) {');
const spawnGap = (sp.match(/^var LM_MB_SPAWN_GAP_MS = .*;$/m) || [])[0];
if (a < 0 || b < 0 || !respawn || !spawnGap || appMethods.some((m) => !m) || !deathSwitch || !ucElse || !idxFilter || !isElClient || !worldReset) { console.log('FAIL code not found'); process.exit(1); }

interface DeathCellStub {
    spectator: number;
    _removedIdx?: number;
}
interface DeathCtx {
    console: { log(): void; warn(): void };
    toastr: Record<string, unknown>;
    Date: DateConstructor;
    menuShown: number;
    menuHidden: number;
    menuDropped?: number;
    respawns: number;
    timers: Array<{ f: () => void; ms: number }>;
    window?: DeathCtx;
    setTimeout?: (f: () => void, ms: number) => number;
    Unit?: new(n: number) => { active: boolean };
    spects?: unknown[];
    multiboxPlayerEnabled?: number | null;
    defaultmapsettings?: { mbSwitchAfterDeath: boolean; mbAutoRespawn: boolean };
    legendmod?: {
        play: boolean;
        serverType?: string;
        isLegendWorld?: boolean;
        removedCells: DeathCellStub[];
        cells: Array<DeathCellStub | null>;
        indexedCells: Record<number, DeathCellStub | null>;
    };
    _elDeathUiLockedUntil?: number;
    mainPlayerDeadMbActive?: boolean;
    mainDies?: () => void;
    threw?: string;
}
function death(o: { unitAlive: boolean; focus?: number; switchOff?: boolean; removed?: DeathCellStub[]; holes?: boolean; elLock?: boolean }): DeathCtx {
    const ctx: DeathCtx = { console: { log: noop, warn: noop }, toastr: {}, Date, menuShown: 0, menuHidden: 0, respawns: 0, timers: [] };
    ctx.window = ctx;
    ctx.setTimeout = (f, ms) => { ctx.timers.push({ f, ms }); return ctx.timers.length; };
    vm.createContext(ctx);
    vm.runInContext(sourcePaths.NET_TICK_PER_ENTRY + v4.slice(a, b), ctx);
    vm.runInContext(spawnGap + '\nwindow.Unit = class Unit { constructor(n) { this.number = n; this.player = true; this.active = true; this.connectionOpened = true; }\n' +
        'isSocketOpen() { return true; }\nhandleSendNick() { window.respawns++; return true; }\n' + respawn + '\n}\n' +
        'var defaultmapsettings = window.defaultmapsettings = { mbSwitchAfterDeath: true, mbAutoRespawn: false };\n' +
        /* showMenu drops a call during the Expanding Land death UI lock (app-core.js) */
        'var application = window.application = { hideMenu() { window.menuHidden++; }, showMenu() { if (_isExpandingLandClient(legendmod) && Number(window._elDeathUiLockedUntil) > Date.now()) window.menuDropped = (window.menuDropped || 0) + 1; else window.menuShown++; }, mbSlots: [0, 1], selectedOldProfile: 0,\n' +
        'onPlayerDeath() {\n' + deathSwitch + '\n},\n' + appMethods.join(',\n') + '};\n' +
        'function lmIdxClear(a) { return []; }\n' + idxFilter + '\n' +
        'var legendmod = window.legendmod = { play: true, multiBoxPlayerExists: true, playerCells: [], cells: [], food: [], viruses: [], removedCells: [], indexedCells: {},\n' + worldReset + ' }, LM = legendmod;\n' +
        'var profiles = [], ogarcopythelb = {}; function play() { legendmod.play = true; }\n' + isElClient + '\n' +
        'window.mainDies = function () { legendmod.play = false; ' + ucElse!.slice(4) + ' };', ctx);
    const u = new ctx.Unit!(1); u.active = o.unitAlive;
    ctx.spects!.length = 0; ctx.spects!.push(u);
    ctx.multiboxPlayerEnabled = o.focus || null;
    /* o.switchOff: Settings "Auto-switch focus after death" off */
    if (o.switchOff) ctx.defaultmapsettings!.mbSwitchAfterDeath = false;
    if (o.removed) { o.removed.forEach((c, i) => { c._removedIdx = i; }); ctx.legendmod!.removedCells = o.removed; }
    /* o.holes: empty entries in the main connection's cell list and index */
    if (o.holes) { ctx.legendmod!.cells = [null, { spectator: 1 }, { spectator: 0 }]; ctx.legendmod!.indexedCells = { 5: null, 6: { spectator: 1 }, 7: { spectator: 0 } }; }
    /* o.elLock: Expanding Land, the eat FX just set the 650 ms death UI lock (world-cell-updates.js) */
    if (o.elLock) { ctx.legendmod!.serverType = 'expandingland'; ctx.legendmod!.isLegendWorld = true; ctx._elDeathUiLockedUntil = Date.now() + 650; }
    try { ctx.mainDies!.call(ctx.legendmod); } catch (e) { ctx.threw = String((e && typeof e === 'object' && 'message' in e ? (e as { message?: unknown }).message : null) || e); }
    return ctx;
}
{
    const c = death({ unitAlive: false });
    check('main dies, the unit is dead: the death menu, no focus, the dead unit is not spawned',
        c.menuShown === 1 && c.menuHidden === 0 && !c.multiboxPlayerEnabled && c.respawns === 0,
        'menu ' + c.menuShown + '/' + c.menuHidden + ' focus=' + c.multiboxPlayerEnabled + ' spawns=' + c.respawns);
    const r = death({ unitAlive: true });
    check('main dies, the unit lives: the focus goes to it, no menu', r.menuShown === 0 && r.multiboxPlayerEnabled === 1 && r.respawns === 0,
        'menu ' + r.menuShown + ' focus=' + r.multiboxPlayerEnabled);
    /* "Auto-switch focus after death" off: the death alone moves no focus, and the session goes on
     * while the unit lives (the menu opened over it); with nothing alive the menu as before */
    const off = death({ unitAlive: true, switchOff: true });
    check('switch after death off, main dies while the unit lives: the focus stays on the dead main player, no menu (the unit plays on)',
        off.menuShown === 0 && !off.multiboxPlayerEnabled && off.respawns === 0, 'menu ' + off.menuShown + ' focus=' + off.multiboxPlayerEnabled);
    const offDead = death({ unitAlive: false, switchOff: true });
    check('    ... the unit dead too: the death menu, no focus moved', offDead.menuShown === 1 && !offDead.multiboxPlayerEnabled && offDead.respawns === 0,
        'menu ' + offDead.menuShown + ' focus=' + offDead.multiboxPlayerEnabled);
    const offBg = death({ unitAlive: true, switchOff: true, focus: 1 });
    check('    ... main dies in the background (the living unit in focus): the focus stays on the unit, no menu, the dead main view flushed as with the setting on',
        offBg.menuShown === 0 && offBg.multiboxPlayerEnabled === 1 && offBg.mainPlayerDeadMbActive === true,
        'menu ' + offBg.menuShown + ' focus=' + offBg.multiboxPlayerEnabled + ' flushed=' + offBg.mainPlayerDeadMbActive);
    /* EL2-2: Expanding Land, the unit dead (or connecting), the eat FX's death UI lock running:
     * showMenu dropped the one call and the menu never came back; it waits for the lock's end */
    const el = death({ unitAlive: false, elLock: true });
    const elT = el.timers.slice();
    el._elDeathUiLockedUntil = 0; /* the lock ran out */
    elT.forEach((t) => t.f());
    check('EL2-2: Expanding Land, main dies beside a dead unit during the death UI lock: the menu comes when the lock ends',
        !el.threw && el.menuShown === 1 && !el.menuDropped && elT.length === 1 && elT[0].ms > 600 && elT[0].ms <= 670,
        (el.threw || '') + ' menu ' + el.menuShown + ' dropped=' + el.menuDropped + ' timers=' + elT.map((t) => t.ms).join());
    const elBack = death({ unitAlive: false, elLock: true });
    elBack.legendmod!.play = true; /* played again before the lock ended */
    elBack._elDeathUiLockedUntil = 0;
    elBack.timers.forEach((t) => t.f());
    check('    ... played again before the lock ended: no menu', elBack.menuShown === 0 && !elBack.menuDropped, 'menu ' + elBack.menuShown);
    const elNoLock = death({ unitAlive: false });
    check('    ... no lock (other servers): the menu at once, no timer', elNoLock.menuShown === 1 && elNoLock.timers.length === 0, 'menu ' + elNoLock.menuShown);
    /* fading removed cells: the main connection's go, the unit's stay with their new slots
     * (the frame drops a hidden one only when its slot is right) */
    const rm: DeathCellStub[] = [{ spectator: 0 }, { spectator: 1 }, { spectator: 0 }, { spectator: 1 }];
    const d = death({ unitAlive: true, removed: rm.slice() });
    const kept = d.legendmod!.removedCells;
    check('main dies, the unit lives: its fading cells stay listed with their slots, the main ones leave the list',
        kept.length === 2 && kept.every((c2, i) => c2.spectator === 1 && c2._removedIdx === i) && rm[0]._removedIdx === -1 && rm[2]._removedIdx === -1,
        kept.map((c2) => c2._removedIdx).join(',') + ' / ' + rm.map((c2) => c2._removedIdx).join(','));
    /* peer #7: a null hole in the main cells / index did not stop the flush half way */
    const h = death({ unitAlive: true, holes: true });
    check('main dies, the unit lives, empty entries in the main cells and index: no throw, only the unit\'s cells stay, the focus goes to the unit',
        !h.threw && h.legendmod!.cells.length === 1 && h.legendmod!.cells[0]!.spectator === 1 && Object.keys(h.legendmod!.indexedCells).join() === '6' &&
        h.multiboxPlayerEnabled === 1 && h.mainPlayerDeadMbActive === true, h.threw || Object.keys(h.legendmod!.indexedCells).join());
    /* the other death checks (Senpa, Garix, Sigmally, Expanding Land): each death menu after
     * onPlayerDeath is gated by lmMbDeathMenuDue (nothing of ours alive), none by the focus or the
     * "Auto-switch focus after death" setting (Garix and Senpa always opened it with the setting off) */
    const calls: string[] = [];
    for (let i = v4.indexOf('onPlayerDeath();'); i >= 0; i = v4.indexOf('onPlayerDeath();', i + 1)) {
        const m = v4.indexOf('showMenu(', i);
        if (m > 0 && m - i < 1500 && v4.slice(i, m).indexOf('onPlayerDeath();', 1) < 0) calls.push(v4.slice(i, m));
    }
    const elA = v4.indexOf('Auto-respawn owns the screen when enabled.'), elB = v4.indexOf('SHOW THE LM DEATH SCREEN DIRECTLY', elA);
    check('every death menu after onPlayerDeath (' + calls.length + ' callers + Expanding Land) waits for nothing of ours alive (lmMbDeathMenuDue)',
        calls.length >= 3 && calls.every((c2) => c2.indexOf('lmMbDeathMenuDue()') >= 0 && c2.indexOf('multiboxPlayerEnabled') < 0) &&
        elA > 0 && elB > elA && v4.slice(elA, elB).indexOf('lmMbDeathMenuDue()') >= 0, calls.map((c2) => c2.indexOf('lmMbDeathMenuDue()') >= 0 ? 1 : 0).join(''));
}

/* 2. Pause: LM.sendPosition with the focus on the main player or on the unit */
{
    const head = '        sendPosition(cell, target2, specialcommand, periodic) {';
    const st = v4.indexOf(head);
    const mm = st < 0 ? null : /\n        [A-Za-z_$][\w$]*\([^)]*\) \{\n/.exec(v4.slice(st + head.length));
    if (!mm) { console.log('FAIL sendPosition not found'); process.exit(1); }
    const m = v4.slice(st, st + head.length + mm.index).trim().replace(/,\s*$/, '');
    const sendFor = (focus: number | null, pause: boolean, inactive?: string): string => {
        const ctx: {
            console: { log(): void };
            Date: DateConstructor;
            window?: unknown;
            multiboxPlayerEnabled?: number | null;
            legendmod?: { sendPosition(): void };
            sent?: string[];
        } = { console: { log: noop }, Date };
        ctx.window = ctx;
        vm.createContext(ctx);
        vm.runInContext('var defaultmapsettings = { mbInactive: ' + JSON.stringify(inactive || 'move') + ' };\n' + inactiveRule + '\n' +
            'var sent = window.sent = []; window.userBots = {};\n' +
            'var LM = window.legendmod = { ' + m + ',\n' +
            ' isSocketOpen() { return true; }, connectionOpened: true, _lmConnIs() { return true; }, clientKey: 1, integrity: false, vector: [[0, 0]], vnr: 0, serverType: "garix", play: true, pause: ' + pause + ',\n' +
            ' createView(n) { return new DataView(new ArrayBuffer(n)); }, sendBuffer(v) { sent.push(v.getInt32(3, true) + "," + v.getInt32(7, true)); },\n' +
            ' playerX: 1000, playerY: 1000, viewXTrue: 1000, viewYTrue: 1000, targetX: 1000, targetY: 1000, cursorX: 4000, cursorY: 1000, distX: 3000, distY: 0 };\n' +
            'var legendmod = LM;', ctx);
        ctx.multiboxPlayerEnabled = focus;
        ctx.legendmod!.sendPosition();
        return ctx.sent![0];
    };
    check('Pause, focus on the main player: it holds', sendFor(null, true) === '1000,1000', sendFor(null, true));
    check('Pause, focus on the unit: the main player holds too (kept running)', sendFor(1, true) === '1000,1000', sendFor(1, true));
    check('no Pause, focus on the unit: the main player keeps moving (Inactive players: Keep moving)', sendFor(1, false) === '4000,1000', sendFor(1, false));
    check('no Pause, focus on the unit: the main player holds at the view centre (Inactive players: Stay still)', sendFor(1, false, 'stay') === '1000,1000', sendFor(1, false, 'stay'));
    check('Pause with Keep moving or Stay still: the inactive main player holds', sendFor(1, true, 'move') === '1000,1000' && sendFor(1, true, 'stay') === '1000,1000');
    check('focus on the main player: it follows the cursor with either choice', sendFor(null, false, 'move') === sendFor(null, false, 'stay') && sendFor(null, false, 'stay') !== '1000,1000', sendFor(null, false, 'stay'));
}

/* 2b. the same feed / split with the same settings: the selected unit (spect.js sendEject, sendSplit,
 *     the atomic double / triple / quad split) aims as the main player (LM.sendEject / sendSplit /
 *     sendDoubleSplit... through LM.sendPosition): Limit position (followStraight), dance, a crazy
 *     split's held position (lockPosition). The unit's feed and atomic splits sent the raw cursor.
 *     And the inactive player with "Freeze inactive" and "Keep moving" both off: the unit holds at
 *     its centre like the main player (it sent nothing and ran on to the last target). */
{
    const lmMethod = (head: string): string | null => {
        const st = v4.indexOf(head);
        const mm = st < 0 ? null : /\n        [A-Za-z_$][\w$]*\([^)]*\) \{\n/.exec(v4.slice(st + head.length));
        return mm ? v4.slice(st, st + head.length + mm.index).trim().replace(/,\s*$/, '') : null;
    };
    const mainM = ['        sendPosition(cell, target2, specialcommand, periodic) {', '        sendEject() {', '        sendSplit() {', '        sendDoubleSplit() {',
        '        sendTripleSplit() {', '        sendQuadSplit() {'].map(lmMethod);
    const unitM = ['    sendCursor() {', '    _lmAimSend() {', '    _lmAimHeld() {', '    _lmKeepAim(rx, ry) {', '    _lmCentreOk() {', '    _lmAimPtOk() {', '    _lmEmitSplit(count) {', '    _lmAimTarget() {', '    sendEject() {', '    sendSplit() {', '    _usesMultiSplitOpcodes() {',
        '    sendDoubleSplit() {', '    sendTripleSplit() {', '    sendQuadSplit() {'].map((m) => block(sp, m));
    if (mainM.concat(unitM).some((m) => !m)) check('feed / split aim code found', false);
    else {
        interface EnvOpts {
            server?: string;
            inactive?: string;
            keep?: boolean;
            straight?: boolean;
            dance?: boolean;
            lock?: boolean;
            pause?: boolean;
        }
        interface AimUnit {
            playerX: number;
            playerY: number;
            distX?: number;
            distY?: number;
            active: boolean;
            _lmLife?: number;
            _lmCentreLife?: number;
            _lmAimPt?: unknown;
            transformReady?: () => boolean;
            sendCursor(): void;
            sendEject(): void;
            sendSplit(): void;
            sendDoubleSplit(): void;
            sendTripleSplit(): void;
            sendQuadSplit(): void;
            [k: string]: unknown;
        }
        interface AimCtx {
            console: { log(): void };
            Date: { now(): number };
            Math: Math;
            Number: NumberConstructor;
            window?: AimCtx;
            defaultmapsettings?: { mbInactive: string };
            sent?: string[];
            multiboxPlayerEnabled?: number | null;
            followStraight?: boolean;
            lockPosition?: boolean;
            _lmLockBy?: { to: unknown };
            LMEvents?: { _has(): boolean; emit(n: string, d: { count: number; unit: number }): void };
            setInterval?: (f: () => void) => number;
            clearInterval?: () => void;
            legendmod?: {
                dance: boolean;
                pause: boolean;
                play: boolean;
                cursorX: number;
                cursorY: number;
                viewXTrue?: number | undefined;
                viewYTrue?: number | undefined;
                _lmLife?: number;
                sendPosition(): boolean;
                [k: string]: unknown;
            };
            Unit?: new() => AimUnit;
        }
        const env = (o: EnvOpts): AimCtx => {
            const ctx: AimCtx = { console: { log: noop }, Date: { now: () => 1000 }, Math, Number };
            ctx.window = ctx;
            vm.createContext(ctx);
            vm.runInContext(sourcePaths.NET_TICK_PER_ENTRY + 'var defaultmapsettings = { mbInactive: ' + JSON.stringify(o.inactive || (o.keep === false ? 'stay' : 'move')) + ' };\n' + inactiveRule + '\n' +
                'var sent = window.sent = []; window.userBots = {}; window.LMEvents = { _has() { return false; } };\n' +
                'var LM = window.legendmod = { ' + mainM.join(',\n') + ',\n' +
                ' isSocketOpen() { return true; }, connectionOpened: true, _lmConnIs() { return true; }, clientKey: 1, integrity: false, vector: [[0, 0]], vnr: 0, serverType: "' + o.server + '", play: true, pause: false,\n' +
                ' createView(n) { return new DataView(new ArrayBuffer(n)); }, sendBuffer(v) { sent.push(v.getInt32(3, true) + "," + v.getInt32(7, true)); }, sendAction(a) { sent.push("op" + a); },\n' +
                ' sendMessage(v) { sent.push(v.getInt32(1, true) + "," + v.getInt32(5, true)); }, protocolKey: 0,\n' +
                ' playerX: 1000, playerY: 1000, viewXTrue: 1000, viewYTrue: 1000, targetX: 1000, targetY: 1000, cursorX: 4000, cursorY: 1300, distX: 0, distY: 0, dance: false };\n' +
                'var legendmod = LM;\n' +
                'window.Unit = class Unit { constructor() { this.number = 2; this.player = true; this.active = true; this.playerX = 1000; this.playerY = 1000; }\n' +
                'convertX(x) { return x; } convertY(y) { return y; } rawToWorldX(x) { return x; } rawToWorldY(y) { return y; } worldToRawX(x) { return x; } worldToRawY(y) { return y; }\n' +
                'sendPosition(x, y) { sent.push(Math.round(x) + "," + Math.round(y)); return true; } sendAction(a) { sent.push("op" + a); } getOwnPlayerCells() { return []; }\n' +
                unitM.join('\n') + '\n};', ctx);
            ctx.followStraight = !!o.straight; ctx.legendmod!.dance = !!o.dance; ctx.lockPosition = !!o.lock; ctx.legendmod!.pause = !!o.pause;
            return ctx;
        };
        const mainSeq = (o: EnvOpts, m: string): string => { const ctx = env(o); ctx.multiboxPlayerEnabled = null; (ctx.legendmod![m] as () => void)(); return ctx.sent!.join(' '); };
        const unitSeq = (o: EnvOpts, m: string): string => { const ctx = env(o); ctx.multiboxPlayerEnabled = 2; (new ctx.Unit!()[m] as () => void)(); return ctx.sent!.join(' '); };
        const cases: Array<[string, EnvOpts]> = [['plain', {}], ['Limit position', { straight: true }], ['dance', { dance: true }], ['crazy split hold', { lock: true }], ['Pause', { pause: true }],
            ['crazy split hold + Limit position', { lock: true, straight: true }], ['crazy split hold + dance', { lock: true, dance: true }]];
        for (const [name, o] of cases) {
            for (const [m, server] of [['sendEject', 'garix'], ['sendSplit', 'garix'], ['sendDoubleSplit', 'imsolo'], ['sendTripleSplit', 'agar2'], ['sendQuadSplit', 'private']]) {
                const so = Object.assign({ server }, o), mm = mainSeq(so, m), uu = unitSeq(so, m);
                check('unit ' + m + ' (' + server + ', ' + name + '): same aim and opcode as the main player [' + mm + ']', mm === uu && mm.length > 0, 'main ' + mm + ' / unit ' + uu);
            }
        }
        /* the cursor loop of the unit you control sends what LM.sendPosition sends for the main player
         * you control, in its order: a held Limit position / dance key over the crazy split's hold
         * and over Pause, the hold (nothing) over Pause (the unit's Pause hold is its centre, the main
         * player's its pause point: both 1000,1000 here) */
        const tickCases: Array<[string, EnvOpts]> = cases.concat([['Pause + Limit position', { pause: true, straight: true }], ['Pause + dance', { pause: true, dance: true }], ['Pause + crazy split hold', { pause: true, lock: true }]]);
        for (const [name, o] of tickCases) {
            const so = Object.assign({ server: 'garix' }, o);
            const m = env(so); m.multiboxPlayerEnabled = null; m.legendmod!.sendPosition();
            const u = env(so); let tickFn: (() => void) | null = null; u.setInterval = (f) => { tickFn = f; return 1; }; u.clearInterval = noop;
            u.multiboxPlayerEnabled = 2; new u.Unit!().sendCursor(); tickFn!();
            check('unit you control, cursor loop (' + name + '): same aim as the main player you control [' + m.sent!.join(' ') + ']', m.sent!.join(' ') === u.sent!.join(' '), 'main ' + m.sent!.join(' ') + ' / unit ' + u.sent!.join(' '));
        }
        /* the crazy split's hold belongs to the player it was pressed for (window._lmLockBy.to): the
         * player switched to during it moves, the one switched away from stays held */
        {
            const ctx = env({ server: 'garix', lock: true, keep: true });
            let tickFn: (() => void) | null = null;
            ctx.setInterval = (f) => { tickFn = f; return 1; };
            ctx.clearInterval = noop;
            const u = new ctx.Unit!();
            u.distX = 500; u.distY = 0; /* its Keep moving target would be 1500,1000 */
            u.sendCursor();
            ctx._lmLockBy = { to: u }; ctx.multiboxPlayerEnabled = null;
            ctx.legendmod!.sendPosition(); tickFn!();
            const outA = ctx.sent!.join(' ');
            ctx.sent!.length = 0; ctx._lmLockBy = { to: ctx.legendmod }; ctx.multiboxPlayerEnabled = 2;
            ctx.legendmod!.sendPosition(); tickFn!();
            const outB = ctx.sent!.join(' ');
            ctx.sent!.length = 0; ctx._lmLockBy = { to: u };
            ctx.legendmod!.sendPosition(); tickFn!();
            const outC = ctx.sent!.join(' ');
            check('crazy split hold pressed for P2, switched to P1 during it: P1 follows the cursor, P2 (inactive, Keep moving) sends nothing',
                outA === '4000,1300', outA);
            check('    ... pressed for P1, switched to P2: P2 follows the cursor, the inactive P1 sends nothing', outB === '4000,1300', outB);
            check('    ... pressed for P2 and P2 controlled: held (nothing sent by P2), the inactive P1 runs on as before (Keep moving)', outC === '4000,1300', outC);
        }
        /* a unit's split sends LMEvents 'split' with its number */
        {
            const ctx = env({ server: 'garix' }), got: string[] = [];
            ctx.LMEvents = { _has: () => true, emit: (n, d) => { got.push(n + ':' + d.count + ':' + d.unit); } };
            ctx.multiboxPlayerEnabled = 2;
            const u = new ctx.Unit!();
            u.sendSplit(); u.sendQuadSplit();
            check('unit split: LMEvents split with unit (one per split, one for an atomic quad split)', got.join() === 'split:1:2,split:4:2', got.join());
        }
        /* "Inactive players" Stay still: the inactive unit holds its centre (the inactive main player holds the view centre) */
        {
            const ctx = env({ server: 'garix', keep: false });
            let tickFn: (() => void) | null = null;
            ctx.setInterval = (f) => { tickFn = f; return 1; };
            ctx.clearInterval = noop;
            ctx.multiboxPlayerEnabled = null;
            const u = new ctx.Unit!();
            u.sendCursor(); tickFn!();
            check('inactive unit, Inactive players: Stay still: holds at its centre', ctx.sent!.join() === '1000,1000', ctx.sent!.join());
            ctx.sent!.length = 0;
            ctx.multiboxPlayerEnabled = 2;
            ctx.legendmod!.sendPosition();
            check('inactive main player, Stay still: holds at the view centre (unchanged)', ctx.sent!.join() === '1000,1000', ctx.sent!.join());
        }
        /* each choice for the unit: controlled it learns its offset to the cursor (+3000, +300); left
         * alone it runs on by it (Keep moving) or holds (Stay still); a change applies at the next tick */
        {
            const ctx = env({ server: 'garix', keep: true });
            let tickFn: (() => void) | null = null;
            ctx.setInterval = (f) => { tickFn = f; return 1; };
            ctx.clearInterval = noop;
            const u = new ctx.Unit!();
            ctx.multiboxPlayerEnabled = 2;
            u.sendCursor(); tickFn!();
            ctx.multiboxPlayerEnabled = null;
            ctx.sent!.length = 0; tickFn!();
            check('inactive unit, Inactive players: Keep moving: runs on toward where the cursor was', ctx.sent!.join() === '4000,1300', ctx.sent!.join());
            ctx.defaultmapsettings!.mbInactive = 'stay';
            ctx.sent!.length = 0; tickFn!();
            check('    ... switched to Stay still: holds at its centre at the next tick (live)', ctx.sent!.join() === '1000,1000', ctx.sent!.join());
            ctx.defaultmapsettings!.mbInactive = 'move';
            ctx.sent!.length = 0; tickFn!();
            check('    ... back to Keep moving: runs on again by the same offset', ctx.sent!.join() === '4000,1300', ctx.sent!.join());
            u.playerX = NaN;
            ctx.defaultmapsettings!.mbInactive = 'stay';
            ctx.sent!.length = 0; tickFn!();
            check('    ... Stay still before the unit has a centre: nothing is sent', ctx.sent!.length === 0, ctx.sent!.join());
            ctx.defaultmapsettings!.mbInactive = 'move';
            ctx.sent!.length = 0; tickFn!();
            check('    ... Keep moving before the unit has a centre: nothing is sent either (no NaN / (0, 0) target)', ctx.sent!.length === 0, ctx.sent!.join());
        }
        /* Move to last target: controlled, the unit aims at the cursor (4000,1300); left alone it goes
         * to that point and stays there while its centre moves (Keep moving would run on by the
         * offset), Pause holds on its centre, a death and the next life never send the old point,
         * the orientation not verified holds; the inactive main player goes to its own point */
        {
            const ctx = env({ server: 'garix', inactive: 'target' });
            let tickFn: (() => void) | null = null;
            ctx.setInterval = (f) => { tickFn = f; return 1; };
            ctx.clearInterval = noop;
            const u = new ctx.Unit!(), out = (): string => { ctx.sent!.length = 0; tickFn!(); return ctx.sent!.join(); };
            ctx.multiboxPlayerEnabled = null;
            u.sendCursor();
            check('inactive unit never controlled, Move to last target: holds at its centre (no point yet)', out() === '1000,1000', ctx.sent!.join());
            ctx.multiboxPlayerEnabled = 2;
            check('    ... controlled: follows the cursor', out() === '4000,1300', ctx.sent!.join());
            ctx.multiboxPlayerEnabled = null;
            check('inactive unit, Move to last target: goes to the point it aimed at (4000,1300)', out() === '4000,1300', ctx.sent!.join());
            u.playerX = 3000; u.playerY = 1200;
            check('    ... its centre moved: the same point (Keep moving would run on to 6000,1500)', out() === '4000,1300', ctx.sent!.join());
            ctx.defaultmapsettings!.mbInactive = 'move';
            const mv = out();
            ctx.defaultmapsettings!.mbInactive = 'target';
            check('    ... (Keep moving, unchanged: 6000,1500)', mv === '6000,1500', mv);
            ctx.legendmod!.pause = true;
            check('    ... Pause: holds on its centre', out() === '3000,1200', ctx.sent!.join());
            ctx.legendmod!.pause = false;
            u.transformReady = () => false;
            check('    ... orientation not verified (transformReady false): holds on its centre, no point through a guessed transform', out() === '3000,1200', ctx.sent!.join());
            delete u.transformReady;
            check('    ... verified again: the point', out() === '4000,1300', ctx.sent!.join());
            u.active = false;
            check('    ... dead: no point (the hold; the real sendPosition sends its last target)', out() === '3000,1200', ctx.sent!.join());
            u.active = true; u._lmLife = 1; u._lmCentreLife = 1; u.playerX = 1500; u.playerY = 1500;
            check('    ... the next life: holds on its new centre, never the point of the last life', out() === '1500,1500', ctx.sent!.join());
            u.playerX = NaN;
            check('    ... before the unit has a centre: nothing is sent', out() === '', ctx.sent!.join());
            u.playerX = 1500;
            /* a controlled send while the orientation is not verified is a hold: the point goes too */
            ctx.multiboxPlayerEnabled = 2; out();
            ctx.multiboxPlayerEnabled = null;
            check('    ... controlled again in this life: the new aim is its point', out() === '4000,1300', ctx.sent!.join());
            ctx.multiboxPlayerEnabled = 2; u.transformReady = () => false; out(); delete u.transformReady;
            ctx.multiboxPlayerEnabled = null;
            check('    ... a controlled hold (orientation not verified) clears the point: it holds', out() === '1500,1500' && u._lmAimPt === null, ctx.sent!.join());

            const m = env({ server: 'garix', inactive: 'target' }), lm = m.legendmod!, send = (): string => { m.sent!.length = 0; lm.sendPosition(); return m.sent!.join(); };
            m.multiboxPlayerEnabled = 2;
            check('inactive main player never controlled, Move to last target: holds at the view centre', send() === '1000,1000', m.sent!.join());
            m.multiboxPlayerEnabled = null;
            check('    ... controlled: follows the cursor', send() === '4000,1300', m.sent!.join());
            m.multiboxPlayerEnabled = 2;
            lm.viewXTrue = 2000; lm.viewYTrue = 900;
            check('inactive main player, Move to last target: goes to its point (4000,1300) while its view centre moves', send() === '4000,1300', m.sent!.join());
            lm.pause = true;
            check('    ... Pause: holds at the view centre', send() === '2000,900', m.sent!.join());
            lm.pause = false;
            lm.play = false;
            check('    ... dead: holds, no point', send() === '2000,900', m.sent!.join());
            lm.play = true; lm._lmLife = 1;
            check('    ... the next life: holds, never the point of the last life', send() === '2000,900', m.sent!.join());
        }
        /* Keep moving runs on where the player was going: the aim that went out while controlled
         * (Limit position: right, +50000; dance at Date.now 1000: up-right), not the raw cursor
         * (+3000, +300); a crazy split's held position sends nothing and leaves the offset; a unit
         * never controlled (no offset yet) holds at its centre. Main player and unit alike. */
        {
            const unitKeep = (o: EnvOpts, betweenFn?: (ctx: AimCtx, u: AimUnit, tick: () => void) => void): [string, string] => {
                const ctx = env(Object.assign({ server: 'garix', keep: true }, o));
                let tickFn: (() => void) | null = null;
                ctx.setInterval = (f) => { tickFn = f; return 1; };
                ctx.clearInterval = noop;
                const u = new ctx.Unit!();
                ctx.multiboxPlayerEnabled = 2;
                u.sendCursor(); tickFn!();
                if (betweenFn) betweenFn(ctx, u, tickFn!);
                const active = ctx.sent!.join(' ');
                ctx.multiboxPlayerEnabled = null;
                ctx.sent!.length = 0; tickFn!();
                return [active, ctx.sent!.join(' ')];
            };
            const ls = unitKeep({ straight: true }), dn = unitKeep({ dance: true });
            check('inactive unit, Keep moving after Limit position: runs on along the line it sent (51000,1000), not toward the cursor (4000,1300)',
                ls[0] === '51000,1000' && ls[1] === '51000,1000', ls.join(' | '));
            check('inactive unit, Keep moving after dance: runs on in the last direction it sent (51000,-49000)', dn[0] === '51000,-49000' && dn[1] === '51000,-49000', dn.join(' | '));
            /* controlled with a plain cursor (+3000, +300), then a crazy split holds the position while the cursor moves */
            const lk = unitKeep({}, (ctx, _u, tickFn) => { ctx.lockPosition = true; ctx.legendmod!.cursorX = 1000; ctx.legendmod!.cursorY = 5000; tickFn(); ctx.lockPosition = false; });
            check('inactive unit, Keep moving after a held position (lockPosition): nothing sent while held, the offset from the last sent aim stays (4000,1300, not 1000,5000)',
                lk[0] === '4000,1300' && lk[1] === '4000,1300', lk.join(' | '));
            /* a unit that never was controlled: no offset yet */
            const ctx = env({ server: 'garix', keep: true });
            let tickFn: (() => void) | null = null;
            ctx.setInterval = (f) => { tickFn = f; return 1; };
            ctx.clearInterval = noop;
            ctx.multiboxPlayerEnabled = null;
            new ctx.Unit!().sendCursor(); tickFn!();
            check('inactive unit never controlled, Keep moving: holds at its centre (sent nothing: a NaN target)', ctx.sent!.join() === '1000,1000', ctx.sent!.join());

            const mainKeep = (o: EnvOpts, betweenFn?: (ctx: AimCtx) => void): [string, string] => {
                const ctx2 = env(Object.assign({ server: 'garix', keep: true }, o));
                ctx2.multiboxPlayerEnabled = null;
                ctx2.legendmod!.sendPosition();
                if (betweenFn) betweenFn(ctx2);
                const active = ctx2.sent!.join(' ');
                ctx2.multiboxPlayerEnabled = 2;
                ctx2.followStraight = false; ctx2.legendmod!.dance = false;
                ctx2.sent!.length = 0; ctx2.legendmod!.sendPosition();
                return [active, ctx2.sent!.join(' ')];
            };
            const mls = mainKeep({ straight: true }), mdn = mainKeep({ dance: true });
            check('inactive main player, Keep moving after Limit position: runs on along the line it sent (51000,1000; kept the offset from before, 1000,1000)',
                mls[0] === '51000,1000' && mls[1] === '51000,1000', mls.join(' | '));
            check('inactive main player, Keep moving after dance: the last direction it sent', mdn[0] === '51000,-49000' && mdn[1] === '51000,-49000', mdn.join(' | '));
            const mlk = mainKeep({}, (ctx2) => { ctx2.lockPosition = true; ctx2.legendmod!.cursorX = 1000; ctx2.legendmod!.cursorY = 5000; ctx2.legendmod!.sendPosition(); ctx2.lockPosition = false; });
            check('inactive main player after a held position: nothing sent while held, the offset from the last sent aim stays', mlk[0] === '4000,1300' && mlk[1] === '4000,1300', mlk.join(' | '));
            const mps = mainKeep({}, (ctx2) => { ctx2.legendmod!.pause = true; ctx2.legendmod!.sendPosition(); ctx2.legendmod!.pause = false; });
            check('inactive main player after Pause (its hold 1000,1000 went out): runs on by the direction from before the pause, as a unit does',
                mps[0] === '4000,1300 1000,1000' && mps[1] === '4000,1300', mps.join(' | '));
            const nv = env({ server: 'garix', keep: true });
            nv.legendmod!.viewXTrue = undefined; nv.legendmod!.viewYTrue = undefined;
            nv.multiboxPlayerEnabled = 2;
            const nvRet = nv.legendmod!.sendPosition();
            check('inactive main player with no view centre yet: nothing is sent (NaN went out as 0,0)', nv.sent!.length === 0 && nvRet === false, nv.sent!.join());
        }
    }
}

/* 3. the main socket's opcode 17 while no multibox frame drives the camera */
{
    const i0 = v4.indexOf('window.testobjectsOpcode17 = data;');
    const caseStart = v4.lastIndexOf('case 17:', i0), caseEnd = v4.indexOf('break;', v4.indexOf('this.scale = _camScale;', i0));
    const frame = block(v4, '        getMultiboxFrame(mainSize) {');
    /* the byte reader of the camera (protocols/opcode-readers.js, ARCH-A13) */
    const opReaders = block(v4, 'var lmOpcodeReaders = {');
    /* the camera helpers the frame uses (lmMbEachPlayer, lmMbCameraBox, ...) */
    const camA = v4.indexOf('var LM_MB_CAMERA_NEAR = '), camHelpers = v4.slice(camA, v4.indexOf('/* OgVer set above', camA));
    if (i0 < 0 || caseStart < 0 || caseEnd < 0 || !frame || !opReaders) { console.log('FAIL opcode 17 not found'); process.exit(1); }
    const body = 'do {' + v4.slice(v4.indexOf(':', caseStart) + 1, caseEnd) + '} while (0);';
    const view = (middle: boolean, focus: number | null, framed?: boolean): string => {
        const ctx: {
            console: { log(): void; warn(): void };
            Date: DateConstructor;
            window?: unknown;
            multiboxPlayerEnabled?: number | null;
            legendmod?: { _lmMbFramed?: boolean; viewX: number; viewY: number };
            op17?: (x: number, y: number) => void;
        } = { console: { log: noop, warn: noop }, Date };
        ctx.window = ctx;
        vm.createContext(ctx);
        vm.runInContext('var defaultmapsettings = { middleMultiView: ' + middle + ' };\n' +
            'var legendmod = window.legendmod = { multiBoxPlayerExists: true, vector: [[0, 0]], vnr: 0, playerCells: [], viewX: 100, viewY: 100 }, LM = legendmod;\n' +
            'var spects = window.spects = [{ number: 1, player: true, playerCellIDs: [], getOwnPlayerCells() { return []; } }];\n' +
            'function getActiveSpect() { return null; }\n' + opReaders + ';\n' + camHelpers + '\nvar drawRender = { ' + frame + ' };\n' +
            'window.op17 = function (x, y) { var data = new DataView(new ArrayBuffer(13)); data.setFloat32(1, x, true); data.setFloat32(5, y, true); data.setFloat32(9, 0.4, true); var s = 1;\n' +
            body + '\n}.bind(legendmod);', ctx);
        ctx.multiboxPlayerEnabled = focus;
        /* what drawRender.setView stores for the frame it computed */
        ctx.legendmod!._lmMbFramed = framed === undefined ? !!vm.runInContext('drawRender.getMultiboxFrame(32)', ctx) : framed;
        ctx.op17!(5000, -3000);
        return ctx.legendmod!.viewX + ',' + ctx.legendmod!.viewY;
    };
    check('both dead, spectating: the camera follows the server', view(false, null) === '5000,-3000', view(false, null));
    check('both dead, spectating, "View on middle of both": the camera follows the server (was frozen)', view(true, null) === '5000,-3000', view(true, null));
    check('focus on a respawning unit, main dead: the camera follows the server (was frozen)', view(false, 1) === '5000,-3000', view(false, 1));
    check('a multibox frame drives the camera: opcode 17 leaves the view centre to it', view(true, 1, true) === '100,100', view(true, 1, true));
}

/* 4. a unit that dies and respawns on the same socket (spect.js terminate, beforecalculation,
 * calculatePlayerMassAndPosition, recalculatePlayerMass) */
{
    const term = block(sp, '    terminate(reason) {'), before = block(sp, '    beforecalculation() {');
    const calc = block(sp, '    calculatePlayerMassAndPosition(ownCells) {'), recalc = block(sp, '    recalculatePlayerMass(ownCells) {');
    if (!term || !before || !calc || !recalc) { console.log('FAIL terminate / beforecalculation / calculatePlayerMassAndPosition / recalculatePlayerMass not found'); process.exit(1); }
    /* o.use: the player uses the death menu (a key in the nick field) before the respawn; o.typing: the nick
     * field has the focus; o.esc: the unit died with the main player alive (no death menu), then the main
     * player died and the menu was opened by hand (Esc) */
    const life = (mainAlive: boolean, opts?: { use?: boolean; typing?: boolean; esc?: boolean }) => {
        const o = opts || {};
        const listeners: Array<[string, (e: { target: unknown }) => void]> = [], cleared: unknown[] = [];
        const el = (inMenu: boolean) => ({ closest: (sel: string) => (inMenu && sel.indexOf('#overlays') >= 0 ? {} : null) });
        const doc = { activeElement: el(false), addEventListener: (type: string, fn: (e: { target: unknown }) => void) => listeners.push([type, fn]) };
        interface LifeUnit {
            active: boolean;
            openSecond: boolean;
            cells: Array<{ size: number; targetSize: number; x: number; y: number }>;
            playerScore: number;
            playerMass: number;
            playerSize: number;
            playerMinMass: number;
            playerMaxMass: number;
            playerSplitCells: number;
            STE: number; MTE: number; BMTE: number; BSTE: number; TTE: number; PTE: number;
            beforecalculation(): void;
            terminate(): void;
        }
        const ctx: {
            console: { log(): void; warn(): void };
            toastr: Record<string, unknown>;
            Date: DateConstructor; Math: Math; menuShown: number; menuHidden: number;
            document: typeof doc;
            clearTimeout: (t: unknown) => number;
            window?: unknown;
            Unit?: new(n: number) => LifeUnit;
            spects?: unknown[];
            multiboxPlayerEnabled?: number | null;
            legendmod?: { play: boolean };
            application?: { _lmAutoRespMenuT?: number | null; showMenu(): void; hideMenu(): void };
        } = { console: { log: noop, warn: noop }, toastr: {}, Date, Math, menuShown: 0, menuHidden: 0, document: doc, clearTimeout: (t) => cleared.push(t) };
        ctx.window = ctx;
        vm.createContext(ctx);
        vm.runInContext(sourcePaths.NET_TICK_PER_ENTRY + v4.slice(a, b), ctx);
        vm.runInContext((block(v4, 'function lmApplyMassThresholds(') || '') + '\nwindow.Unit = class Unit { constructor(n) { this.number = n; this.player = true; this.active = true; this.cells = []; this.openSecond = false; this.playerScore = 0; }\n' +
            'getOwnPlayerCells() { return this.cells.slice(); }\n' + term + '\n' + before + '\n' + calc + '\n' + recalc + '\n' + unitSyncFns + '\n}\n' +
            'var application = window.application = { showMenu() { window.menuShown++; }, hideMenu() { window.menuHidden++; } };\n' +
            'var defaultmapsettings = window.defaultmapsettings = { showStatsSTE: true, dominationRate: 4 / 3, dominatedRate: 3 / 4 };\n' +
            'var legendmod = window.legendmod = { play: ' + mainAlive + ', selectBiggestCell: false }, LM = legendmod;', ctx);
        const u = new ctx.Unit!(1);
        const cells = (size: number, n: number) => Array.from({ length: n }, () => ({ size, targetSize: size, x: 0, y: 0 }));
        ctx.spects!.length = 0; ctx.spects!.push(u);
        ctx.multiboxPlayerEnabled = null;
        u.cells = cells(300, 3); u.beforecalculation();          /* first life: focus, 2700 mass */
        const first = +(ctx.multiboxPlayerEnabled || 0), score1 = u.playerScore;
        if (o.esc) ctx.legendmod!.play = true;
        u.cells = []; u.terminate();                             /* dies */
        if (o.esc) { ctx.legendmod!.play = false; ctx.application!.showMenu(); }
        const dead = +(ctx.multiboxPlayerEnabled || 0), menuAtDeath = ctx.menuShown;
        const stats = [u.playerScore, u.playerMass, u.playerSize, u.playerMinMass, u.playerMaxMass, u.playerSplitCells, u.STE, u.MTE, u.BMTE, u.BSTE, u.TTE, u.PTE];
        const hiddenBefore = ctx.menuHidden;
        if (o.use) listeners.filter((l) => l[0] === 'keydown').forEach((l) => l[1]({ target: el(true) }));
        if (o.typing) doc.activeElement = el(true);
        /* the auto-respawn's delayed showMenu (application.showMenu) is pending */
        ctx.application!._lmAutoRespMenuT = 77;
        u.active = true; u.cells = cells(40, 1); u.beforecalculation();  /* background auto-respawn, same socket: 16 mass */
        return {
            focus: [first, dead, +(ctx.multiboxPlayerEnabled || 0)].join(','), score1, stats: stats.join(','), score2: u.playerScore,
            menu: [menuAtDeath, hiddenBefore, ctx.menuHidden].join(','),
            timer: (ctx.application!._lmAutoRespMenuT === null && cleared.indexOf(77) >= 0) ? 'cleared' : 'pending'
        };
    };
    const dead = life(false), alive = life(true);
    check('main dead: a unit that respawns on its socket takes the focus again (mouse and keys went to the dead main)', dead.focus === '1,0,1', dead.focus);
    check('main alive: a background respawn of the unit does not take the focus', alive.focus === '1,0,0', alive.focus);
    check('a unit that dies: score, mass, sizes, cell count and split / eat numbers are 0 (kept the dead life\'s)',
        dead.score1 === 2700 && dead.stats === '0,0,0,0,0,0,0,0,0,0,0,0', dead.score1 + ' / ' + dead.stats);
    check('the next life shows only its own score (showed the best score of every life)', dead.score2 === 16 && alive.score2 === 16, dead.score2 + ',' + alive.score2);
    check('main dead: the death menu shown when the last unit died is hidden when the unit respawns and takes the focus',
        dead.menu === '1,0,1', 'shown at death, hidden before, hidden after the respawn = ' + dead.menu);
    check('main dead: hiding it also cancels the auto-respawn\'s delayed menu (it came back over the unit)', dead.timer === 'cleared', dead.timer);
    check('main alive: a background respawn does not touch the menu', alive.menu === '0,0,0' && alive.timer === 'pending', alive.menu + ' ' + alive.timer);
    const used = life(false, { use: true }), typing = life(false, { typing: true }), esc = life(false, { esc: true });
    check('main dead: the player used the death menu (a key in it) before the respawn: it stays up', used.menu === '1,0,0' && used.timer === 'pending', used.menu + ' ' + used.timer);
    check('main dead: the nick field has the focus at the respawn: the menu stays up', typing.menu === '1,0,0', typing.menu);
    check('main dead: a menu opened by hand (no death menu of the unit): the respawn leaves it up', esc.menu === '1,0,0' && esc.focus === '1,0,1', esc.menu + ' focus ' + esc.focus);
}

/* 5. the whole ogario/spect.js: the unit's split / eat numbers against the main player's
 * recalculatePlayerMass, and the opcode 87 (reCAPTCHA v3) answer after a reconnect */
{
    const rec = block(v4, '        recalculatePlayerMass() {');
    if (!rec) { console.log('FAIL recalculatePlayerMass not found'); process.exit(1); }
    interface WholeUnit {
        number: number; player: boolean; socket: { id: number } | null; connectionGeneration: number; integrity: boolean;
        active: boolean; playerScore: number; playerMass: number; playerSize: number; playerMinMass: number; playerMaxMass: number;
        playerSplitCells: number; STE: number; MTE: number; BMTE: number; BSTE: number; TTE: number; PTE: number;
        resetConnectionState(): void;
        calculatePlayerMassAndPosition(c: Array<{ size: number; targetSize: number; x: number; y: number; spectator: number; removed: boolean }>): void;
        beforecalculation(): void;
        sendMessage(): void;
        handleMessage(v: DataView): void;
        [k: string]: unknown;
    }
    const ctx: {
        console: { log(): void; warn(): void; error(): void };
        Date: DateConstructor; Math: Math; JSON: JSON; Object: ObjectConstructor; Array: ArrayConstructor; Map: MapConstructor; Set: SetConstructor;
        Number: NumberConstructor; String: StringConstructor; Boolean: BooleanConstructor; Infinity: number; NaN: number; isFinite: typeof isFinite;
        setInterval: () => number; clearInterval: () => void; setTimeout: () => number; clearTimeout: () => void;
        toastr: { warning(): void; error(): void };
        WebSocket: { CONNECTING: number; OPEN: number };
        window?: unknown;
        Spect?: { prototype: WholeUnit };
        spects?: WholeUnit[];
        defaultmapsettings?: { dominationRate: number; dominatedRate: number; showStatsSTE: boolean; tripleSplitRange?: boolean };
        legendmod?: { playerCellsMulti: unknown[] };
        multiboxPlayerEnabled?: number | null;
        agarCaptcha?: { requestCaptchaV3(action: string, cb: (tok: string) => void): void };
    } = {
        console: { log: noop, warn: noop, error: noop }, Date, Math, JSON, Object, Array, Map, Set, Number, String, Boolean, Infinity, NaN, isFinite,
        setInterval: () => 1, clearInterval: noop, setTimeout: () => 1, clearTimeout: noop, toastr: { warning: noop, error: noop },
        WebSocket: { CONNECTING: 0, OPEN: 1 }
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(sourcePaths.NET_TICK_PER_ENTRY + v4.slice(a, b), ctx);
    vm.runInContext('var legendmod = window.legendmod = { play: false, multiBoxPlayerExists: true, playerCellsMulti: [], cells: [], foodMulti: [], viruses: [], indexedCells: {}, removedCells: [], selectBiggestCell: false };\n' +
        'var defaultmapsettings = window.defaultmapsettings = { dominationRate: 4 / 3, dominatedRate: 3 / 4, showStatsSTE: true };\n' +
        'var application = window.application = { showMenu() { }, hideMenu() { }, mbSlots: [0, 1], selectedOldProfile: 0 };\n' +
        'var profiles = [];\nfunction lmUnitCellId(id, n) { return id + n * 4294967296; }\n' +
        (block(v4, 'function lmApplyMassThresholds(') || '') + '\n' + sp + '\nwindow.Spect = Spect;', ctx);
    const u = Object.create(ctx.Spect!.prototype) as WholeUnit;
    u.number = 1; u.player = true; u.socket = null; u.connectionGeneration = 1; u.integrity = true;
    u.resetConnectionState();
    ctx.spects!.push(u);
    const diffs: string[] = [];
    for (const mass of [100, 1000, 7777, 22500]) {
        const size = Math.sqrt(mass * 100);
        u.active = true; u.playerScore = 0;
        u.calculatePlayerMassAndPosition([{ size, targetSize: size, x: 0, y: 0, spectator: 1, removed: false }]);
        const m = vm.runInContext('(function(){ var o = { playerScore: 0, playerMass: ' + mass + ', _playerMinSize: ' + size + ', _playerMaxSize: ' + size + ', selectBiggestCell: false, playerCells: [1],\n' +
            rec.trim().replace(/^recalculatePlayerMass\(\)/, 'recalc: function ()') + '}; window.multiboxPlayerEnabled = null; o.recalc(); return o; })()', ctx) as Record<string, number>;
        for (const k2 of ['STE', 'MTE', 'BMTE', 'BSTE', 'TTE', 'PTE'] as const) if (u[k2] !== m[k2]) diffs.push(mass + ' ' + k2 + ' unit ' + u[k2] + ' main ' + m[k2]);
    }
    check('the unit\'s split / eat numbers equal the main player\'s for the same mass (STE, MTE used other rates)', !diffs.length, diffs.join('; '));

    /* Triple split range alone: the unit's smallest / biggest cell mass is kept up to date, as the
     * main player's (its guard had every setting but tripleSplitRange) */
    const dms = ctx.defaultmapsettings!, keepDms = Object.assign({}, dms);
    dms.showStatsSTE = false; dms.tripleSplitRange = true;
    u.playerMinMass = u.playerMaxMass = 0;
    u.calculatePlayerMassAndPosition([{ size: 100, targetSize: 100, x: 0, y: 0, spectator: 1, removed: false },
        { size: 300, targetSize: 300, x: 10, y: 0, spectator: 1, removed: false }]);
    check('Triple split range alone: the unit\'s smallest and biggest cell mass are updated (stayed 0)',
        u.playerMinMass === 100 && u.playerMaxMass === 900 && u.playerSplitCells === 2, u.playerMinMass + ',' + u.playerMaxMass + ',' + u.playerSplitCells);
    delete dms.tripleSplitRange;
    Object.assign(dms, keepDms);

    /* a unit with no own cell any more (before terminate): its numbers are 0, not the last cells' */
    const nums = (): string => [u.playerMass, u.playerSize, u.playerMinMass, u.playerMaxMass, u.playerSplitCells, u.STE, u.MTE, u.BMTE, u.BSTE, u.TTE, u.PTE].join(',');
    const one = () => [{ size: 300, targetSize: 300, x: 0, y: 0, spectator: 1, removed: false }];
    u.calculatePlayerMassAndPosition(one());
    const had = u.playerMass;
    u.calculatePlayerMassAndPosition([]);
    const z1 = nums();
    u.calculatePlayerMassAndPosition(one());
    ctx.legendmod!.playerCellsMulti = [];
    ctx.multiboxPlayerEnabled = null;
    u.beforecalculation();                                 /* a packet with no own cell in it */
    const z2 = nums();
    check('no own cell: mass, size, smallest / biggest, cell count and split / eat numbers are 0 (kept the last cells\')',
        had === 900 && z1 === '0,0,0,0,0,0,0,0,0,0,0' && z2 === z1, had + ' / ' + z1 + ' / ' + z2);

    /* opcode 87: the token answers the socket that asked, never a newer one */
    const sent: Array<{ id: number } | null> = [];
    let answer: (tok: string) => void = noop;
    ctx.agarCaptcha = { requestCaptchaV3(_action, cb) { answer = cb; } };
    u.sendMessage = () => sent.push(u.socket);
    const ask = (): void => { const v = new DataView(new ArrayBuffer(1)); v.setUint8(0, 87); u.handleMessage(v); };
    const s1 = { id: 1 }, s2 = { id: 2 };
    u.socket = s1; u.connectionGeneration = 5; ask(); answer('tok');
    const same = sent.length === 1 && sent[0] === s1;
    sent.length = 0;
    u.socket = s1; u.connectionGeneration = 5; ask();
    u.socket = s2; u.connectionGeneration = 6;            /* dropped and reconnected before reCAPTCHA answered */
    answer('tok');
    check('opcode 87: the token goes to the socket that asked', same, sent.length + ' sent');
    check('opcode 87: after a reconnect the late token is not sent on the new socket', sent.length === 0, sent.length + ' sent');
}

interface MbUnitObj {
    number: number;
    player: boolean;
    slotId: number;
    slotEpoch: number;
    active: boolean | null;
    closed?: boolean;
    open?: boolean;
    openSecond?: boolean;
    playerMass?: number;
    playerScore?: number;
    socket: object | null;
    reconnectTimer?: unknown;
    connectionGeneration: number;
    connectionOpened?: boolean;
    accessTokenSent?: boolean;
    transformReady?: () => boolean;
    _lmSpawnHold?: () => boolean;
    _lmOwn?: Array<{ x: number; y: number; size: number; targetSize: number; spectator: number }>;
    _lmHeld?: boolean;
    _lmPlaced?: boolean;
    _lmRemoved?: boolean;
    _lmSpawnedOnce?: boolean;
    _lmHasSpawned?: boolean;
    _lmLife?: number;
    _lmDeadIdle?: boolean;
    _lmLastSpawnReq?: number;
    _lmWantFocusAt?: number;
    _lmFocusOnSpawn?: boolean;
    _lmFocusWait?: number;
    _lmUnitState?: number;
    _reconnectAttempts?: number;
    _openedAt?: number;
    closedByUser?: boolean;
    connects?: number;
    spawnRequests?: number;
    _lmBadUpdates?: number;
    _lmWorldAt?: number;
    _lmResetAt?: number;
    _lmResetGen?: number;
    _lmSpawnGen?: number;
    _lmHello?: boolean;
    clientKey?: number;
    _lmServerType?: string;
    mapOffsetFixed?: boolean;
    nicks?: number;
    sendOk?: boolean;
    terms?: string[];
    integrity?: boolean;
    getOwnPlayerCells(): Array<{ id: number; spectator: number }>;
    beforecalculation(): void;
    resetConnectionState?(): void;
    terminate(reason?: string): void;
    respawn(): void;
    connect(): void;
    onopen(): void;
    onclose(sock: object, gen: number): void;
    handleMessage(v: DataView): void;
    handleSendNick?(): boolean;
    updateCells?: () => boolean;
    calculatePlayerMassAndPosition?: () => void;
    decompressMessage?: () => { length: number; readUInt8(): number };
    onmessage(ev: { data: ArrayBuffer }): void;
    newID(raw: number): number;
    _lmOwnAdd(id: number): void;
    _lmSpawn(kind: string): void;
    _lm102(op: number, extra?: Record<string, unknown>): void;
    _lmPendLogin(p: string): void;
    _lmLoginEnd(guest: boolean): void;
    _lmManualPend(): boolean;
    _lmArmAutoResp(delay: number): boolean;
    _lmUnitSync(why: string): void;
    sendEject?(): void;
    sendSplit?(): void;
    [key: string]: unknown;
}
interface MbAppObj {
    _lmMbMenuByHand(): void;
    menuShown: number;
    menuHidden: number;
    autoResps: number;
    preloaded: string[];
    skins: string[];
    customSkinsMap: Record<string, string>;
    pause: boolean;
    feedIntervalPerm: unknown;
    macroFeedActive: boolean;
    _lmLifeStartAt: number;
    _lmMbRosterEl?: { style: Record<string, string>; className: string; innerHTML: string; firstChild: { title: string }; lastChild: { innerHTML: string } };
    _lmMbRosterHeld?: unknown;
    _lmMbRosterAt?: { left: number; top: number };
    _lmMbMobileRoster?: boolean;
    _lmMbRosterLast?: string;
    _lmMbRosterTap?: unknown;
    statsHUD?: unknown;
    ensureMbSlots(): void;
    multiboxchange(): boolean;
    multiboxback(): boolean;
    mbEnable(): void;
    mbDisable(): void;
    mbAddPlayer(): MbUnitObj | null;
    mbRemovePlayer(slot: number): boolean;
    mbSelectPlayer(slot: number): boolean;
    assignMbSlot(slot: number, prof: number): void;
    _lmMbFocus(): unknown;
    _lmMbRosterHtml(): string;
    _lmMbRosterBind(): void;
    _lmMbRosterPaint(h: string): void;
    _lmMbRosterReset(): void;
    macroFeedPerm(on: boolean): void;
    macroFeed(on: boolean): void;
    split16(): void;
    crazyDoubleSplit(): void;
    [k: string]: unknown;
}
interface MbRegObj {
    slots: Array<MbUnitObj | null>;
    reserved: number[];
    bySource: Map<number, MbUnitObj>;
    ordered: MbUnitObj[];
    tokenSlot: number;
    _busy: boolean;
    _epoch: number;
    _activeSlot: number;
    activeSlot: number;
    revision: number;
    illegalSteps: number;
    setDeathMenuAt(at: number): void;
    setMainHeld(on: boolean, why: string): void;
    mainHeldWhy: string;
    invFirst: string;
    invNames: Record<string, string>;
    stateNames: Record<number, string>;
    ST: { RESPAWN_REQUESTED: number; SPAWN_REQUESTED: number; DEAD_IDLE: number; RECONNECTING: number; CONNECTING: number };
    count(): number;
    get(slot: number): MbUnitObj | null;
    getBySource(n: number): MbUnitObj | null;
    reserve(): { slotId: number; slotEpoch: number };
    release(slot: number, epoch: number): boolean;
    releaseAll(): void;
    attach(u: unknown): boolean;
    isCurrent(u: MbUnitObj): boolean;
    unitState(u: MbUnitObj): number;
    unitStepOk(s0: number, why: string, s1: number): boolean;
    checkInvariants(): number;
    stateDrift(): number;
}
interface MbSceneCtx {
    defaultmapsettings: { multiboxAmount: number; mbSwitchAfterDeath?: boolean; mbAutoRespawn?: boolean; macroFeeding?: number; [k: string]: unknown };
    legendmod: {
        play: boolean; multiBoxPlayerExists: boolean;
        flushSpecsData(): void;
        sendNick(n: string): void;
        indexedCells: Record<string, unknown>;
        [k: string]: unknown;
    };
    spects: Array<MbUnitObj | null>;
    Unit: { prototype: MbUnitObj };
    application: MbAppObj;
    lmMbPlayers: MbRegObj;
    mainPlayerDeadMbActive?: boolean;
    multiboxPlayerEnabled?: number | null;
    _lmMbDeathMenuAt?: number;
    spectHook?: ((sp: MbUnitObj) => void) | null;
    spectThrows?: boolean;
    inner?: unknown;
    lockPosition?: boolean;
    stepWarned?: Record<string, unknown>;
    profiles: Array<{ skinURL: string }>;
    core: { registerSkin(): void; split(): void };
    Date: DateConstructor | { now(): number };
    setTimeout: (f: () => void, ms?: number) => number;
    clearTimeout: (id: number) => void;
    setInterval: (f: () => void, ms?: number) => number;
    clearInterval: () => void;
    requestAnimationFrame: (f: (now: number) => void) => number;
    cancelAnimationFrame: () => void;
    performance: { now(): number };
    $: () => { hide(): void; show(): void };
    ogario: unknown;
    resetonkeydown: () => void;
    LMEvents: { on(ev: string, fn: (d: { slot?: number; reason?: string; unit?: number; previous?: number; scope?: string; active?: boolean; living?: number }) => void): void };
    lmDeathScope: (src: number) => string;
    lmSetMbUnit(n: number, u?: MbUnitObj): void;
    lmMbProfileIdx(u: MbUnitObj): number;
    lmMbRemoveUnit(u: MbUnitObj, why: string): boolean;
    lmMbTokenSlot(u: MbUnitObj): boolean;
    lmMbEachPlayer(fn: (p: unknown, slot: number) => void): void;
    lmMbFocused(): { number: number; player?: boolean } | null;
    lmActiveUnit(b: boolean): { target: unknown };
    lmMultiboxControlledPlayer(): number;
    lmMbSlotOf(p: unknown): number;
    lmMbAutoFocusOk(u: MbUnitObj): boolean;
    lmMbStatus(u: MbUnitObj, written?: boolean): string;
    lmMbPendingUnit(): MbUnitObj | null;
    addBox(): MbUnitObj | null;
    getActiveSpect(n: number): MbUnitObj;
    play(): void;
    _lmMobileFeedHeld?: () => boolean;
    _lmMobileFeedStop?: () => void;
    [k: string]: unknown;
}

/* 6. 1 to 6 playing clients x Full Map off / on (lib/mbplayers.js: the main player and units 1, 2,
 * 18, 5, 9; Full Map tiles 3, 4, 20, 21), with the real onPlayerDeath switch, terminate,
 * beforecalculation, respawn, lmDeathScope, multiboxchange / multiboxback / ensureMbSlots:
 * - deaths one by one, the main player first, then always the controlled unit: the focus goes to a
 *   living player (never a Full Map tile), the death scope is 'unit' while another one lives, the
 *   death menu comes once, at the last death; the last unit's respawn takes the focus and hides
 *   that menu; after each, every cell is drawn once and each player's own mass is right.
 * - the switch keys visit every player once, in order, both ways; each unit plays its own profile.
 * - enabling multibox opens one controlled unit and keeps Full Map; K playing clients can be opened
 *   (Add Player), each in its own slot.
 * A configuration the code fails would be marked KNOWN with the reason (lib/mbplayers.js verdict); none is. */
{
    const opt = { v4: process.argv[2], sp: process.argv[3], app: true };
    const t0 = Date.now();
    for (let K = 1; K <= 6; K++) for (const fm of [false, true]) {
        const tag = 'K=' + K + ' (Full Map ' + (fm ? 'on' : 'off') + ')';
        const tiles = fm ? MB.TILE_IDS.length : 0;
        {
            const s = MB.scene(Object.assign({ players: K, fullMap: fm }, opt));
            MB.populate(s);
            s.step(2);
            const c = s.ctx as unknown as MbSceneCtx;
            const app = c.application, scope = c.lmDeathScope, bad: string[] = [];
            const note = (what: string, ok: boolean): void => { if (!ok) bad.push(what); };
            const audit = (what: string): void => { const r = s.audit(); note(what + ': ' + r.text, r.ok); };
            const living = (): number[] => s.players.filter((p) => p && p.alive && p.unit).map((p) => p!.src);
            s.kill(1); s.step(1);
            if (K > 1) note('main died: focus ' + s.focus() + ', menu ' + app.menuShown + ', scope ' + scope(0),
                living().includes(s.focus()) && app.menuShown === 0 && app.autoResps === 0 && scope(0) === 'unit');
            else note('main died alone: ' + app.autoResps + ' auto-respawn, scope ' + scope(0), app.autoResps === 1 && s.focus() === 0 && scope(0) === 'all');
            audit('main died');
            let lastSlot = 0;
            while (living().length) {
                const srcId = s.focus(), p = s.players.find((q) => q && q.src === srcId && q.alive);
                if (!p) { note('focus ' + srcId + ' is on no living player', false); break; }
                s.kill(p.slot!); s.step(1);
                lastSlot = p.slot!;
                const left = living().length;
                note('P' + p.slot + ' died (' + left + ' left): focus ' + s.focus() + ', menu ' + app.menuShown + ', scope ' + scope(srcId), left
                    ? living().includes(s.focus()) && app.menuShown === 0 && scope(srcId) === 'unit'
                    : s.focus() === 0 && app.menuShown === 1 && scope(srcId) === 'all');
                audit('P' + p.slot + ' died');
            }
            if (lastSlot) {
                const hidden = app.menuHidden;
                s.respawn(lastSlot); s.step(1);
                note('P' + lastSlot + ' respawned: focus ' + s.focus() + ', menu hidden ' + (app.menuHidden - hidden),
                    s.focus() === s.player(lastSlot)!.src && app.menuHidden === hidden + 1 && app.menuShown === 1);
                audit('P' + lastSlot + ' respawned');
            }
            MB.verdict(check, tag + ': deaths one by one: the focus to a living player, one death menu at the last, the respawn takes the focus, cells and mass right',
                !bad.length, bad.join(' / '));
        }
        if (K < 2) continue;
        {
            const s = MB.scene(Object.assign({ players: K, fullMap: fm }, opt));
            MB.populate(s);
            s.step(1);
            const c = s.ctx as unknown as MbSceneCtx, app = c.application;
            app.ensureMbSlots();
            c.lmSetMbUnit(0); /* each unit took the focus at its first spawn: start on the main player */
            const units = s.players.slice(1).map((p) => p!.src), fwd: number[] = [], back: number[] = [];
            for (let i = 0; i < K; i++) { app.multiboxchange(); fwd.push(s.focus()); }
            const skins = app.preloaded.slice();
            for (let i = 0; i < K; i++) { app.multiboxback(); back.push(s.focus()); }
            check(tag + ': the switch keys visit every player once, in order, both ways',
                fwd.join() === units.concat([0]).join() && back.join() === units.slice().reverse().concat([0]).join(), fwd + ' / ' + back);
            /* the unit's skin is loaded by its link only, never stored under its nick (that replaced the
             * main player's skin when both have the nick) */
            check(tag + ': each unit plays its own profile (its slot\'s), its skin loaded by its link only', skins.length === K - 1 && new Set(skins).size === skins.length &&
                !skins.includes('skin0') && skins.every((u, i) => u === 'skin' + (i + 1)) && !app.skins.length, skins.join(',') + ' / nick ' + app.skins.join(','));
        }
        {
            const s = MB.scene(Object.assign({ players: 1, fullMap: fm }, opt));
            const c = s.ctx as unknown as MbSceneCtx, app = c.application;
            const units = (): MbUnitObj[] => c.spects.filter((u): u is MbUnitObj => !!u && u.player);
            c.defaultmapsettings.multiboxAmount = K; /* Settings "Maximum Multibox players" */
            app.multiboxchange();
            const u = units(), open = c.spects.filter((x) => x && !x.player && !x.closed).length;
            /* it takes the focus at its first spawn (spect.js beforecalculation, once it has a place on the map) */
            MB.verdict(check, tag + ': enabling multibox opens one unit (controlled from its first spawn) and keeps Full Map',
                u.length === 1 && s.focus() === 0 && open === tiles, u.length + ' unit, focus ' + s.focus() + ', tiles ' + open + ' of ' + tiles);
            app.multiboxchange();
            check(tag + ': the switch key again: no second unit (it switches)', units().length === 1);
            if (K > 2) {
                /* Add Player opens one more each time, in the next slot */
                for (let i = 2; i < K; i++) app.mbAddPlayer();
                check(tag + ': ' + K + ' playing clients can be opened (Add Player), slots 2..' + K, units().length === K - 1 &&
                    units().map((x) => x.slotId).join() === Array.from({ length: K - 1 }, (_, i) => i + 2).join() && c.lmMbPlayers.count() === K, (units().length + 1) + ' playing');
                const tilesBefore = c.spects.filter((x) => x && !x.player).length;
                app.mbDisable();
                check(tag + ': multibox off: every unit closed, the slots free, focus on P1, ' + (fm ? 'the tiles stay' : 'nothing else closed'), units().length === 0 &&
                    c.lmMbPlayers.count() === 1 && s.focus() === 0 && c.spects.filter((x) => x && !x.player).length === tilesBefore && s.LM.multiBoxPlayerExists === false);
            }
        }
    }
    console.log('info 1 to 6 players x Full Map off / on: ' + (Date.now() - t0) + ' ms');
}
/* 5b. the player calls (application.mbEnable / mbAddPlayer / mbRemovePlayer / mbSelectPlayer, lmMbPlayers)
 * against the cases of the Multibox 2.0 specification (section 13) */
{
    const opt = { v4: process.argv[2], sp: process.argv[3], app: true };
    const fresh = (cap?: number) => {
        const s = MB.scene(Object.assign({ players: 1 }, opt));
        const c = s.ctx as unknown as MbSceneCtx;
        c.defaultmapsettings.multiboxAmount = cap || 6;
        return { s, c, app: c.application, reg: c.lmMbPlayers, units: (): MbUnitObj[] => c.spects.filter((x): x is MbUnitObj => !!x && x.player) };
    };
    {
        const { s, app, units } = fresh(3);
        app.mbEnable(); app.mbEnable();
        check('repeated enable: one unit (P2), the main player controlled until its first spawn', units().length === 1 && units()[0].slotId === 2 && s.focus() === 0);
        /* its first own cell (spect.js beforecalculation): it takes the focus */
        const p2 = units()[0];
        p2._lmOwn = [{ x: 0, y: 0, size: 60, targetSize: 60, spectator: p2.number }]; p2.active = true; p2._lmUnitSync('own cell');
        p2.beforecalculation();
        check('    ... its first spawn: P2 controlled', s.focus() === p2.number, s.focus());
        const u3 = app.mbAddPlayer();
        check('add one: P3 opens in slot 3 and the focus stays where it was (also at its first spawn)', !!u3 && u3.slotId === 3 && units().length === 2 && s.focus() === units()[0].number);
        check('Settings "Maximum Multibox players" 3 (an old saved value): no fourth player', app.mbAddPlayer() === null && units().length === 2);
    }
    {
        /* the shipped maximum, 2: P1 + P2 only */
        const { app, units } = fresh(2);
        app.mbEnable();
        check('the shipped maximum 2 (P1 + P2): enable opens P2, Add Player no third player', units().length === 1 && units()[0].slotId === 2 && app.mbAddPlayer() === null && units().length === 1);
    }
    /* a choice made while a unit's first spawn waits for its place on the map (spect.js _lmSpawnHold,
     * up to 3 s; here a stand-in that holds while `held`): the player chosen keeps the focus when that
     * spawn goes through (it took the focus back: P1 controlled, rings on the unit, the roster and the
     * phone indicator on P2); with no choice the unit still takes it at its first spawn */
    {
        const pending = (o: { cap?: number }) => {
            const { s, c, app, units } = fresh(o.cap || 3);
            app.mbEnable();
            const u = units()[units().length - 1];
            u._lmHeld = true;
            u._lmSpawnHold = function () { return !!this._lmHeld; };
            u._lmOwn = [{ x: 0, y: 0, size: 60, targetSize: 60, spectator: u.number }]; u.active = true; u._lmUnitSync('own cell');
            u.beforecalculation();
            return { s, c, app, units, u, held: s.focus(), go() { u._lmHeld = false; u.beforecalculation(); return s.focus(); } };
        };
        let t = pending({});
        check('first spawn held (orientation not verified): P1 controlled meanwhile', t.held === 0 && !t.u._lmSpawnedOnce, t.held);
        check('    ... no choice made: the unit takes the focus when its spawn goes through (start of multibox)', t.go() === t.u.number);
        t = pending({});
        t.app.mbSelectPlayer(1);
        check('P1 chosen (roster / mbSelectPlayer(1)) while the first spawn of P2 is held: P1 stays controlled when it goes through', t.go() === 0 && t.u._lmSpawnedOnce === true &&
            t.c.lmMbPlayers.activeSlot === 1, t.s.focus());
        t.app.mbSelectPlayer(2);
        check('    ... P2 chosen afterwards: P2 controlled, its life unchanged (no respawn)', t.s.focus() === t.u.number && t.u.spawnRequests === 0, t.s.focus() + ' / ' + t.u.spawnRequests);
        t.app.mbSelectPlayer(1);
        t.u.openSecond = false; t.u.beforecalculation();
        check('    ... a later background spawn of P2 does not take the focus from the living P1', t.s.focus() === 0, t.s.focus());
        t = pending({});
        t.app.mbSelectPlayer(2);
        check('P2 itself chosen before its first spawn: it is controlled, and stays so when the spawn goes through', t.s.focus() === t.u.number && t.go() === t.u.number, t.s.focus());
        t = pending({});
        t.app.mbSelectPlayer(2); t.app.mbSelectPlayer(1);
        check('P1 -> P2 -> P1 before the first spawn of P2: the last choice (P1) stays controlled', t.go() === 0, t.s.focus());
        t = pending({});
        t.app.multiboxchange(); t.app.multiboxchange();
        check('the switch key twice (P2, back to P1) before the first spawn of P2: P1 stays controlled', t.go() === 0, t.s.focus());
        t = pending({});
        t.app.mbSelectPlayer(1);
        t.s.LM.play = false; /* the main player chosen is not alive (dead, or still in the menu) */
        check('P1 chosen but not alive when the first spawn of P2 goes through: P2 takes the focus', t.go() === t.u.number, t.s.focus());
        /* a third player: P3 added while P2 is controlled; the player chooses P1 before P3 spawns */
        {
            const { s, c, app, units } = fresh(3);
            app.mbEnable();
            const p2 = units()[0];
            p2._lmOwn = [{ x: 0, y: 0, size: 60, targetSize: 60, spectator: p2.number }]; p2.active = true; p2._lmUnitSync('own cell');
            p2.beforecalculation();
            const p3 = app.mbAddPlayer()!;
            p3._lmHeld = true; p3._lmSpawnHold = function () { return !!this._lmHeld; };
            p3._lmOwn = [{ x: 9, y: 9, size: 60, targetSize: 60, spectator: p3.number }]; p3.active = true; p3._lmUnitSync('own cell');
            p3.beforecalculation();
            app.mbSelectPlayer(1);
            p3._lmHeld = false; p3.beforecalculation();
            check('three players: P1 chosen while the first spawn of P3 is held: P1 stays controlled', s.focus() === 0 && p3._lmSpawnedOnce === true, s.focus());
            const p4 = (c.defaultmapsettings.multiboxAmount = 4, app.mbAddPlayer()!);
            p4._lmOwn = [{ x: 5, y: 5, size: 60, targetSize: 60, spectator: p4.number }]; p4.active = true; p4._lmUnitSync('own cell');
            p4.beforecalculation();
            check('    ... an extra player added afterwards (Add Player): its first spawn does not take the focus from living P1', s.focus() === 0 && p4._lmSpawnedOnce === true, s.focus());
            app.mbSelectPlayer(4);
            check('    ... chosen by the player: P4 controlled', s.focus() === p4.number, s.focus());
        }
        /* decision 1: P2 of the switch key / mbEnable takes the focus at its first spawn, an optional P3
         * of Add Player does not (the player you control keeps it); a hold that ran out unverified
         * gives no focus until the place is known, and the latest choice wins over it */
        {
            const { s, c, app, units } = fresh(4);
            app.mbEnable();
            const p2 = units()[0];
            p2._lmOwn = [{ x: 0, y: 0, size: 60, targetSize: 60, spectator: p2.number }]; p2.active = true; p2._lmUnitSync('own cell');
            p2.beforecalculation();
            const p3 = app.mbAddPlayer()!;
            p3._lmOwn = [{ x: 9, y: 9, size: 60, targetSize: 60, spectator: p3.number }]; p3.active = true; p3._lmUnitSync('own cell');
            p3.beforecalculation();
            check('P2 controlled from its first spawn; P3 added (Add Player): its verified first spawn leaves P2 controlled', s.focus() === p2.number && p3._lmSpawnedOnce === true,
                s.focus() + ' / ' + p2.number);
            const p4 = app.mbAddPlayer()!;
            app.mbSelectPlayer(4);
            p4._lmOwn = [{ x: 7, y: 7, size: 60, targetSize: 60, spectator: p4.number }]; p4.active = true; p4._lmUnitSync('own cell');
            p4.beforecalculation();
            check('    ... P4 added and chosen before its first spawn: controlled, and stays so when it spawns', s.focus() === p4.number, s.focus());
            const q = fresh(4);
            q.app.mbEnable();
            const u = q.units()[0];
            u.transformReady = function () { return !!this._lmPlaced; };
            u._lmOwn = [{ x: 0, y: 0, size: 60, targetSize: 60, spectator: u.number }]; u.active = true; u._lmUnitSync('own cell');
            u.beforecalculation();
            check('P2\'s first spawn after a hold that ran out unverified: P1 stays controlled, the focus waits', q.s.focus() === 0 && u._lmFocusWait === 1, q.s.focus());
            const u3 = q.app.mbAddPlayer()!;
            q.app.mbSelectPlayer(3);
            u._lmPlaced = true; u.beforecalculation();
            /* P3 is not spawned yet: the choice waits (handoff 2026-11-28 section 2), P1 keeps the control */
            check('    ... P3 (not spawned yet) chosen meanwhile, the latest choice: P1 keeps the control while it spawns, P2 verified later does not take it',
                q.s.focus() === 0 && !u._lmFocusWait && pendOf(q.c) === u3 && u3.spawnRequests === 1, q.s.focus());
            u3._lmOwn = [{ x: 3, y: 3, size: 60, targetSize: 60, spectator: u3.number }]; u3.active = true; u3._lmUnitSync('own cell');
            u3.beforecalculation();
            check('    ... P3 spawns: it takes the control, once', q.s.focus() === u3.number && !pendOf(q.c), q.s.focus());
            void c;
        }
    }
    {
        const { c, app, reg, units } = fresh(6);
        app.mbEnable();
        const held = reg.reserve(); /* a slot held while its unit is being made */
        for (let i = 0; i < 6; i++) app.mbAddPlayer();
        check('max six players, the slot being made included: 4 more open, then none', units().length === 4 && reg.count() === 6 && held.slotId === 3 &&
            units().map((x) => x.slotId).join() === '2,4,5,6', units().map((x) => x.slotId).join());
        check('    ... addBox at six gives nothing (no extra socket)', c.addBox() === null && units().length === 4);
        reg.release(held.slotId, held.slotEpoch);
        c.spectHook = () => { c.inner = c.addBox(); };
        const u = c.addBox();
        check('    ... no unit is made while another one is (no reentrant creation)', !!u && u.slotId === 3 && c.inner === null && units().length === 5);
    }
    /* the maximum lowered while more players are open (Settings "Maximum Multibox players"): nobody
     * is closed and nobody loses a profile; Add Player only refuses until the open players are within it */
    {
        const { c, app, reg, units } = fresh(4);
        app.mbEnable();
        const p3 = app.mbAddPlayer()!, p4 = app.mbAddPlayer()!;
        app.ensureMbSlots();
        const before = units().map((u) => c.lmMbProfileIdx(u)).join();
        c.defaultmapsettings.multiboxAmount = 2;
        app.ensureMbSlots(); /* as setProfile runs it (a profile chosen, a load, an import) */
        app.assignMbSlot(1, 5); /* P1 controlled: P1 takes profile 5, no other slot changes (assignMbSlot) */
        check('maximum 4 -> 2 with P2, P3, P4 open: none closed, P3 / P4 keep their profiles (' + before + ' -> ' + units().map((u) => c.lmMbProfileIdx(u)).join() + ')',
            units().length === 3 && units().every((u) => !u.closed) && reg.count() === 4 && before === '1,2,3' && c.lmMbProfileIdx(p3) === 2 && c.lmMbProfileIdx(p4) === 3);
        check('    ... Add Player refuses (no new socket)', app.mbAddPlayer() === null && units().length === 3 && reg.count() === 4);
        c.defaultmapsettings.multiboxAmount = 3;
        check('    ... raised to 3, four still open: it still refuses', app.mbAddPlayer() === null && units().length === 3);
        app.mbRemovePlayer(4);
        check('    ... P4 removed (three open, the maximum): still refuses; P3 keeps its profile', app.mbAddPlayer() === null && units().length === 2 && c.lmMbProfileIdx(p3) === 2);
        app.mbRemovePlayer(3);
        const n3 = app.mbAddPlayer();
        check('    ... P3 removed too (within the maximum): Add Player opens P3 again, with the profile it had', !!n3 && n3.slotId === 3 && units().length === 2 && c.lmMbProfileIdx(n3) === 2);
    }
    {
        const { c, app, reg } = fresh(6);
        app.mbEnable();
        c.spectThrows = true;
        let threw = false;
        try { c.addBox(); } catch (_e) { threw = true; }
        check('making a unit fails: its slot is freed again (rollback)', threw && reg.count() === 2 && reg.reserve().slotId === 3);
    }
    /* the registry's refusals and addBox's: what is refused leaves lmMbPlayers as it was (slots,
     * reservations, sources, the slot order, the login slot, busy, revision) */
    const regSnap = (reg: MbRegObj): string => JSON.stringify({ slots: reg.slots.map((u) => (u ? u.number + '@' + u.slotEpoch : null)), reserved: reg.reserved.slice(),
        src: Array.from(reg.bySource, (e) => e[0] + '>' + e[1].slotId + '@' + e[1].slotEpoch), ord: reg.ordered.map((u) => u.slotId + ':' + u.number),
        tok: reg.tokenSlot, busy: reg._busy, count: reg.count() });
    /* Settings "Maximum Multibox players" at the public entry (spect.js addBox, which scripts and
     * older code call directly, not only Add Player): refused before a slot is held or a unit (its
     * socket) made; P1 and the slots taken or being opened count, Full Map tiles never */
    for (const fm of [false, true]) {
        const tag = 'addBox and the maximum (Full Map ' + (fm ? 'on' : 'off') + ')';
        const s = MB.scene(Object.assign({ players: 1, fullMap: fm }, opt));
        const c = s.ctx as unknown as MbSceneCtx;
        const reg = c.lmMbPlayers, app = c.application, units = (): MbUnitObj[] => c.spects.filter((x): x is MbUnitObj => !!x && x.player);
        const tiles = (): number => c.spects.filter((x) => x && !x.player && !x.closed).length, t0n = tiles();
        const countState = { made: 0 };
        const counting = (): void => { countState.made++; };
        c.defaultmapsettings.multiboxAmount = 2;
        const p2 = c.addBox();
        check(tag + ': maximum 2, P2 by a direct addBox (the tiles do not count)', !!p2 && p2.slotId === 2 && reg.count() === 2 && units().length === 1 && tiles() === t0n && (!fm || t0n > 0),
            reg.count() + ' / ' + t0n + ' tiles');
        let before = regSnap(reg), ep = reg._epoch, n = c.spects.length;
        c.spectHook = counting;
        const p3 = c.addBox();
        check(tag + ': maximum 2: a second direct addBox gives null, no unit (socket) made, no slot held, the registry as it was',
            p3 === null && countState.made === 0 && c.spectHook === counting && regSnap(reg) === before && reg._epoch === ep && c.spects.length === n && tiles() === t0n, regSnap(reg));
        c.spectHook = null;
        c.defaultmapsettings.multiboxAmount = 6;
        const more: Array<MbUnitObj | null> = [];
        for (let i = 0; i < 6; i++) more.push(c.addBox());
        check(tag + ': maximum 6: five units at most (P2..P6), then null', more.filter(Boolean).length === 4 && more.slice(4).every((x) => x === null) && units().length === 5 &&
            reg.count() === 6 && units().map((x) => x.slotId).join() === '2,3,4,5,6' && tiles() === t0n, units().map((x) => x.slotId).join());
        /* lowered with six open: nobody closes, direct creation refused until they are within it */
        c.defaultmapsettings.multiboxAmount = 3;
        before = regSnap(reg); ep = reg._epoch; n = c.spects.length; countState.made = 0;
        c.spectHook = counting;
        const low = c.addBox();
        c.spectHook = null;
        check(tag + ': maximum lowered 6 -> 3: the five units stay open, addBox refuses (no socket, no reservation)',
            low === null && countState.made === 0 && units().length === 5 && units().every((x) => !x.closed) && regSnap(reg) === before && reg._epoch === ep && c.spects.length === n);
        app.mbRemovePlayer(3); app.mbRemovePlayer(4); app.mbRemovePlayer(5);
        check(tag + ': ... three removed (P1, P2, P6 open = 3): still refused', c.addBox() === null && reg.count() === 3 && reg.get(6) && reg.get(2));
        app.mbRemovePlayer(6);
        const back = c.addBox();
        check(tag + ': ... within it again: the lowest free slot (3) opens, then the maximum holds', !!back && back.slotId === 3 && reg.count() === 3 && c.addBox() === null);
        /* a unit whose making fails: its reservation is released, the maximum counts it no more */
        c.defaultmapsettings.multiboxAmount = 4;
        before = regSnap(reg);
        c.spectThrows = true;
        let threw = false;
        try { c.addBox(); } catch (e) { threw = /socket refused/.test(e instanceof Error ? e.message : String(e)); }
        const rolled = regSnap(reg) === before && reg.count() === 3;
        const again = c.addBox();
        check(tag + ': maximum 4, the unit\'s making fails: the slot held for it is released (count 3, not busy), the next addBox gets that slot (4), then null',
            threw && rolled && !reg._busy && !!again && again.slotId === 4 && reg.count() === 4 && c.addBox() === null && tiles() === t0n, before + ' -> ' + regSnap(reg));
    }
    {
        const { app, reg } = fresh(6);
        app.mbEnable(); app.mbAddPlayer();
        const p2 = reg.get(2)!, p3 = reg.get(3)!, fake = (o: Record<string, unknown>) => Object.assign({ player: true, number: 90 }, o);
        let before = regSnap(reg), rev = reg.revision;
        const taken = [fake({ slotId: 2, slotEpoch: p2.slotEpoch }), fake({ slotId: 3, slotEpoch: p3.slotEpoch, number: 91 }), fake({ slotId: 2, slotEpoch: reg._epoch + 1 })];
        check('attach: a slot already taken is refused (also with its occupant\'s slotEpoch), the registry as it was',
            taken.every((u) => reg.attach(u) === false) && regSnap(reg) === before && reg.revision === rev && reg.get(2) === p2 && reg.get(3) === p3, regSnap(reg));
        /* the slot test on its own: a reservation for the taken slot (only possible by hand) still leaves the occupant there */
        reg.reserved[2] = 77;
        const forced = reg.attach(fake({ slotId: 2, slotEpoch: 77 }));
        reg.reserved[2] = 0;
        check('    ... also with a matching reservation for that slot: the occupant stays', forced === false && regSnap(reg) === before && reg.get(2) === p2 && reg.getBySource(p2.number) === p2);
        /* P3 goes, its slot is held for the next unit: the old P3 (a late callback) has a stale slotEpoch */
        const e3 = p3.slotEpoch;
        app.mbRemovePlayer(3);
        const r = reg.reserve();
        before = regSnap(reg); rev = reg.revision;
        const stale = [p3, fake({ slotId: 3, slotEpoch: e3 }), fake({ slotId: 3, slotEpoch: r.slotEpoch - 1 }), fake({ slotId: 3, slotEpoch: r.slotEpoch + 1 }), fake({ slotId: 3, slotEpoch: 0 })];
        check('attach: a stale slotEpoch (the removed unit\'s, an older or unknown one, none) is refused, the slot stays held for its unit',
            r.slotId === 3 && stale.every((u) => reg.attach(u) === false) && regSnap(reg) === before && reg.revision === rev && reg.reserved[3] === r.slotEpoch && !reg.isCurrent(p3), regSnap(reg));
        /* a source already registered: another object under P2's number, or P2 itself in a second slot */
        const dup = fake({ number: p2.number, slotId: 3, slotEpoch: r.slotEpoch });
        const slot2 = p2.slotId, ep2 = p2.slotEpoch;
        p2.slotId = 3; p2.slotEpoch = r.slotEpoch;
        const twice = reg.attach(p2);
        p2.slotId = slot2; p2.slotEpoch = ep2;
        check('attach: a source already registered is refused (another unit under its number, the same unit in a second slot), the registry as it was',
            reg.attach(dup) === false && twice === false && regSnap(reg) === before && reg.revision === rev && reg.getBySource(p2.number) === p2 && reg.get(2) === p2, regSnap(reg));
        const ok3 = fake({ number: 92, slotId: 3, slotEpoch: r.slotEpoch });
        check('    ... after the refusals the unit holding the reservation attaches', reg.attach(ok3) === true && reg.get(3) === ok3 && reg.reserved[3] === 0 && reg.getBySource(92) === ok3);
    }
    {
        /* reserve() refuses (spect.js addBox: null before anything is made): six players, or a unit being made */
        const { c, app, reg, units } = fresh(6);
        app.mbEnable();
        for (let i = 0; i < 4; i++) app.mbAddPlayer();
        const before = regSnap(reg), rev = reg.revision, ep = reg._epoch, n = c.spects.length;
        const countSt = { made: 0 };
        const hook = (): void => { countSt.made++; };
        c.spectHook = hook;
        const got = [c.addBox(), app.mbAddPlayer()];
        check('addBox / Add Player with six players: null, no unit made, no reservation, the registry as it was',
            got[0] === null && got[1] === null && countSt.made === 0 && c.spectHook === hook && regSnap(reg) === before && reg.revision === rev && reg._epoch === ep && c.spects.length === n && units().length === 5,
            regSnap(reg));
        c.spectHook = null;
    }
    {
        const { c, app, reg, units } = fresh(6);
        app.mbEnable();
        const hookSt = { inside: null as { ok: boolean; held: boolean } | null };
        c.spectHook = () => {
            const b2 = regSnap(reg), rv = reg.revision, ep = reg._epoch, n = c.spects.length;
            const x = c.addBox(), y = app.mbAddPlayer();
            hookSt.inside = { ok: x === null && y === null && regSnap(reg) === b2 && reg.revision === rv && reg._epoch === ep && c.spects.length === n, held: reg.reserved[3] > 0 && reg._busy };
        };
        const u = c.addBox();
        check('addBox / Add Player while a unit is being made: null, the registry as it was (the slot being made stays held), then that unit is attached',
            !!hookSt.inside && hookSt.inside.ok && hookSt.inside.held && !!u && u.slotId === 3 && reg.get(3) === u && !reg._busy && reg.reserved[3] === 0 && units().length === 2, JSON.stringify(hookSt.inside));
    }
    {
        /* attach refuses the unit just made (spect.js addBox: a slot or source taken twice): it is
         * closed and left out of spects, its reservation freed, null, no playerAdded */
        const { c, app, reg } = fresh(6);
        app.mbEnable();
        const r = reg.reserve(), next = c.spects.reduce((m, x) => (x && x.number > m ? x.number : m), 0) + 1;
        /* a unit a script registered under the number the next connection gets, never put in spects */
        const ghost = { player: true, number: next, slotId: r.slotId, slotEpoch: r.slotEpoch };
        reg.attach(ghost);
        const before = regSnap(reg), n = c.spects.length, added: Array<number | undefined> = [];
        c.LMEvents.on('playerAdded', (d) => { added.push(d.slot); });
        const hookSt = { made: null as MbUnitObj | null };
        c.spectHook = (sp2) => { hookSt.made = sp2; };
        const got = c.addBox();
        check('addBox: a unit attach refuses (its source registered already) is closed and left out of spects, null, the registry as it was, no playerAdded',
            got === null && !!hookSt.made && hookSt.made.number === next && hookSt.made.slotId === 4 && hookSt.made.closed === true && hookSt.made._lmRemoved === true && !c.spects.includes(hookSt.made) &&
            c.spects.length === n && regSnap(reg) === before && reg.getBySource(next) === (ghost as unknown as MbUnitObj) && !added.length && !reg._busy, regSnap(reg));
        reg.release(ghost.slotId, ghost.slotEpoch);
        const u = c.addBox();
        check('    ... the refused slot (4) was freed: with the ghost gone the next unit gets slot 3 under that number, slot 4 is free', !!u && u.slotId === 3 && u.number === next &&
            reg.getBySource(next) === u && reg.reserved[4] === 0 && reg.count() === 3 && added.join() === '3', added.join());
    }
    {
        /* a server change while the unit is being made (LM.flushSpecsData from inside its constructor) */
        const { s, c, app, reg } = fresh(6);
        app.mbEnable();
        const p2 = reg.get(2)!;
        const hookSt = { made: null as MbUnitObj | null };
        c.spectHook = (sp2) => { hookSt.made = sp2; (s.LM as unknown as { flushSpecsData(): void }).flushSpecsData(); };
        const got = c.addBox();
        check('addBox: a server change while the unit is made: null, that unit closed and not in spects, every slot free',
            got === null && !!hookSt.made && hookSt.made.closed === true && !c.spects.length && p2.closed && reg.count() === 1 && reg.reserved.every((x) => !x) && !reg.bySource.size && !reg._busy, regSnap(reg));
    }
    {
        /* the Spect constructor throws: the reservation is rolled back */
        const { c, app, reg, units } = fresh(6);
        app.mbEnable(); app.mbAddPlayer();
        const before = regSnap(reg), n = c.spects.length, added: Array<number | undefined> = [];
        c.LMEvents.on('playerAdded', (d) => { added.push(d.slot); });
        c.spectThrows = true;
        let err: Error | null = null;
        try { c.addBox(); } catch (e) { err = e as Error; }
        const viaAddBox = !!err && /socket refused/.test(err.message) && regSnap(reg) === before && c.spects.length === n && !reg._busy && reg.reserved[4] === 0;
        c.spectThrows = true;
        const viaApp = app.mbAddPlayer();
        const appOk = viaApp === null && regSnap(reg) === before && c.spects.length === n && !reg._busy;
        const u = app.mbAddPlayer();
        check('the Spect constructor throws: addBox throws on, the slot held for it is released, registry and spects as before, not busy',
            viaAddBox, regSnap(reg) + ' ' + (err && err.message));
        check('    ... Add Player catches it and gives null, same rollback; the next Add Player gets that slot (4)', appOk && !!u && u.slotId === 4 && reg.get(4) === u && added.join() === '4' && units().length === 3,
            added.join() + ' ' + regSnap(reg));
    }
    {
        const { s, c, app, reg, units } = fresh(6);
        app.mbEnable();
        for (let i = 0; i < 4; i++) app.mbAddPlayer();
        const p6 = reg.get(6)!, n6 = p6.number;
        units().forEach((x) => { x.active = true; x._lmUnitSync('own cell'); });
        check('remove P3 while P6 stays: P6 keeps slot 6 and its number, nobody is renumbered', app.mbRemovePlayer(3) === true && reg.get(6) === p6 && p6.number === n6 &&
            units().map((x) => x.slotId).join() === '2,4,5,6' && reg.get(3) === null);
        app.mbSelectPlayer(4);
        const p4 = reg.get(4)!;
        app.mbRemovePlayer(4);
        check('remove the selected P4: the focus goes to a living player (the main one)', s.focus() === 0 && p4.closed && !reg.isCurrent(p4) && c.lmMbPlayers.activeSlot === 1);
        s.LM.play = false;
        app.mbSelectPlayer(5);
        app.mbRemovePlayer(5);
        check('    ... main player dead: the next living unit in slot order (P6)', s.focus() === p6.number, s.focus());
        check('P1 cannot be removed', app.mbRemovePlayer(1) === false);
        const seen: string[] = [];
        const each = block(v4, 'function lmMbEachPlayer(');
        if (each) {
            vm.runInContext(each, c as unknown as vm.Context);
            c.lmMbEachPlayer((p, slot) => { seen.push(slot + (p === s.LM ? 'm' : ':' + (p as MbUnitObj).slotId)); });
            check('lmMbEachPlayer (camera, minimap, leaderboard): the players in their slots, P6 stays P6 with P3-P5 gone', seen.join() === '1m,2:2,6:6', seen.join());
        }
    }
    {
        const { c, app, reg, units } = fresh(6);
        app.mbEnable();
        const old = app.mbAddPlayer()!, oldEpoch = old.slotEpoch;
        check('a unit still connecting (no life yet) can be removed', old.active === null && app.mbRemovePlayer(3) === true && old.closed && reg.get(3) === null);
        const neu = app.mbAddPlayer()!;
        check('    ... its slot is used again, with a new slotEpoch', !!neu && neu.slotId === 3 && neu.slotEpoch > oldEpoch && reg.get(3) === neu);
        check('stale callbacks: the old unit is no longer current, its epoch frees nothing, removing it again does nothing',
            !reg.isCurrent(old) && reg.release(3, oldEpoch) === false && reg.get(3) === neu && c.lmMbRemoveUnit(old, 'removed') === false && units().includes(neu));
        check('    ... the login slot: a removed unit never holds it', c.lmMbTokenSlot(old) === false && c.lmMbTokenSlot(neu) === true && reg.tokenSlot === 3);
        const p2 = reg.get(2)!;
        check('    ... one unit at a time logs in with the other account: P2 plays as guest while P3 holds it', c.lmMbTokenSlot(p2) === false);
        app.mbRemovePlayer(3);
        check('    ... the holder removed: the next unit asking gets it', reg.tokenSlot === 0 && c.lmMbTokenSlot(p2) === true && (reg.tokenSlot as number) === 2);
    }
    {
        const { c, app } = fresh(4);
        const ev: string[] = [];
        (['playerAdded', 'playerRemoved'] as const).forEach((t) => c.LMEvents.on(t, (d) => { ev.push(t.slice(6) + d.slot + (d.reason ? ':' + d.reason : '')); }));
        app.mbEnable(); app.mbAddPlayer(); app.mbAddPlayer();
        app.mbRemovePlayer(3); app.mbRemovePlayer(3);
        app.mbDisable();
        check('LMEvents playerAdded / playerRemoved: once per slot occupancy, with the reason', ev.join() === 'Added2,Added3,Added4,Removed3:removed,Removed2:disabled,Removed4:disabled', ev.join());
    }
    /* deaths and spawns in a scene of five players (the units in slots 2-5) */
    {
        const s = MB.scene(Object.assign({ players: 5 }, opt));
        MB.populate(s); s.step(2);
        const c = s.ctx as unknown as MbSceneCtx, app = c.application, p4 = s.player(4)!;
        app.mbSelectPlayer(4);
        s.kill(1); s.step(1);
        check('P1 dies while P4 (controlled) lives: the focus stays on P4', s.focus() === p4.src && c.mainPlayerDeadMbActive === true && app.menuShown === 0, s.focus());
        const s2 = MB.scene(Object.assign({ players: 5 }, opt));
        MB.populate(s2); s2.step(2);
        (s2.ctx as unknown as MbSceneCtx).lmSetMbUnit(0);
        s2.kill(1); s2.step(1);
        check('P1 dies while P1 is controlled: the first living unit in slot order (P2)', s2.focus() === s2.player(2)!.src, s2.focus());
        /* P5 controlled; P2 loses its socket and comes back on its own: P5 keeps the focus */
        app.mbSelectPlayer(5);
        s.reconnect(2); s.step(1);
        check('P2 reconnects and respawns while P5 is controlled: no focus taken, no menu', s.focus() === s.player(5)!.src && app.menuShown === 0, s.focus());
        /* P5 dies: the focus goes on to a living player; P3's background respawn does not take it */
        s.kill(3); s.step(1);
        s.kill(5); s.step(1);
        check('controlled P5 dies, main dead: the next living unit after it in slot order (P2)', s.focus() === s.player(2)!.src, s.focus());
        s.respawn(3, undefined, { background: true }); s.step(1);
        check('    ... P3 respawning in the background does not take it from living P2', s.focus() === s.player(2)!.src);
        const ev: string[] = [];
        c.LMEvents.on('playerDied', (d) => { ev.push('died' + d.slot + ':' + d.living); });
        c.LMEvents.on('playerDisconnected', (d) => { ev.push('disc' + d.slot); });
        s.kill(2); s.step(1);
        s.player(2)!.unit!.terminate();
        check('LMEvents playerDied: once per life, with the slot and how many still live', ev.join() === 'died2:2', ev.join());
    }
    /* decision 6: "Auto-switch focus after death" on: the next living player after the dead one in
     * slot order (P1 included, wrapping round), not P1 first; two players unchanged */
    {
        const s = MB.scene(Object.assign({ players: 4 }, opt));
        MB.populate(s); s.step(2);
        const app = (s.ctx as unknown as MbSceneCtx).application;
        app.mbSelectPlayer(2);
        s.kill(2); s.step(1);
        check('switch after death on, controlled P2 dies (P1, P3, P4 alive): the next living player in slot order, P3 (not P1)', s.focus() === s.player(3)!.src, s.focus());
        app.mbSelectPlayer(4);
        s.kill(4); s.step(1);
        check('    ... controlled P4 dies: round to P1', s.focus() === 0 && app.menuShown === 0, s.focus());
        app.mbSelectPlayer(3);
        s.kill(1); s.step(1);
        check('    ... P1 dies in the background: P3 keeps the focus', s.focus() === s.player(3)!.src, s.focus());
        s.kill(3); s.step(1);
        check('    ... controlled P3 dies, nobody else alive: no spectator, focus on P1\'s view', s.focus() === 0, s.focus());
        const w = MB.scene(Object.assign({ players: 4 }, opt));
        MB.populate(w); w.step(2);
        (w.ctx as unknown as MbSceneCtx).application.mbSelectPlayer(3);
        w.kill(4); w.step(1); w.kill(1); w.step(1);
        w.kill(3); w.step(1);
        check('    ... controlled P3 dies, P4 and P1 dead: round to living P2', w.focus() === w.player(2)!.src, w.focus());
        const t = MB.scene(Object.assign({ players: 2 }, opt));
        MB.populate(t); t.step(2);
        (t.ctx as unknown as MbSceneCtx).application.mbSelectPlayer(2);
        t.kill(2); t.step(1);
        check('    ... two players: controlled P2 dies, P1 alive: P1 (unchanged)', t.focus() === 0, t.focus());
    }
    /* "Auto-switch focus after death" off: a death alone moves no focus; the session goes on while
     * any player lives; a removed or disconnected player in focus still hands it on */
    {
        const off = (K?: number) => {
            const s = MB.scene(Object.assign({ players: K || 4 }, opt));
            const c = s.ctx as unknown as MbSceneCtx;
            c.defaultmapsettings.mbSwitchAfterDeath = false;
            MB.populate(s); s.step(2);
            return { s, c, app: c.application };
        };
        let { s, c, app } = off();
        app.mbSelectPlayer(2);
        s.kill(2); s.step(3);
        check('switch after death off, controlled P2 dies (others alive): the focus stays on dead P2, also over the next updates, no menu',
            s.focus() === s.player(2)!.src && app.menuShown === 0, s.focus() + ' menu ' + app.menuShown);
        s.kill(3); s.step(1);
        check('    ... P3 dies in the background: nothing moves', s.focus() === s.player(2)!.src, s.focus());
        app.mbSelectPlayer(4);
        check('    ... the player chooses living P4: controlled', s.focus() === s.player(4)!.src, s.focus());
        ({ s, c, app } = off());
        c.lmSetMbUnit(0);
        s.kill(2); s.step(1);
        s.kill(1); s.step(1);
        check('    ... controlled P1 dies (P3, P4 alive): the focus stays on P1', s.focus() === 0, s.focus());
        s.respawn(2, undefined, { background: true }); s.step(1);
        check('    ... P2 respawning in the background does not take it from dead P1', s.focus() === 0, s.focus());
        app.mbSelectPlayer(1);
        check('    ... P1 chosen (roster / its key): it spawns again (Play)', s.LM.play === true && s.focus() === 0);
        ({ s, c, app } = off());
        app.mbSelectPlayer(3);
        app.mbRemovePlayer(3);
        check('    ... controlled P3 removed: the focus goes to a living player (P1)', s.focus() === 0, s.focus());
        s.LM.play = false;
        app.mbSelectPlayer(2);
        s.reconnect(2, { respawn: false }); s.step(1);
        check('    ... controlled P2 loses its socket, P1 dead: the next living unit (P4)', s.focus() === s.player(4)!.src, s.focus());
        ({ s, c, app } = off(3));
        app.mbSelectPlayer(2);
        s.kill(1); s.step(1); s.kill(3); s.step(1);
        check('    ... P1 and P3 die in the background: no menu while controlled P2 lives, no respawn of P1 behind it, its dead view flushed',
            app.menuShown === 0 && s.focus() === s.player(2)!.src && app.autoResps === 0 && c.mainPlayerDeadMbActive === true, app.menuShown + ' resp ' + app.autoResps);
        s.kill(2); s.step(1);
        check('    ... the last one (controlled P2) dies: the death menu once, the focus stays', app.menuShown === 1 && s.focus() === s.player(2)!.src, app.menuShown + ' focus ' + s.focus());
        const hidden = app.menuHidden;
        s.respawn(2); s.step(1);
        check('    ... its respawn (the player asked: Tab / roster) hides it, P2 controlled', app.menuHidden - hidden === 1 && s.focus() === s.player(2)!.src, app.menuHidden - hidden);
    }
    /* the last death: the menu once; a unit's spawn hides it, unless the player used it or it is old */
    for (const how of ['spawn', 'used', 'old'] as const) {
        const s = MB.scene(Object.assign({ players: 3 }, opt));
        MB.populate(s); s.step(2);
        const c = s.ctx as unknown as MbSceneCtx, app = c.application;
        s.kill(1); s.step(1); s.kill(2); s.step(1); s.kill(3); s.step(1);
        const shown = app.menuShown, hidden = app.menuHidden;
        if (how === 'used') s.useMenu();
        if (how === 'old') c._lmMbDeathMenuAt = Date.now() - 31000;
        s.respawn(3, undefined, { background: true }); s.step(1);
        check('last death: one menu; ' + (how === 'spawn' ? 'the unit spawning again hides it and takes the focus' : how === 'used' ? 'the player clicked into it: it stays' : 'older than 30 s: it stays'),
            shown === 1 && s.focus() === s.player(3)!.src && app.menuHidden - hidden === (how === 'spawn' ? 1 : 0), shown + ' / ' + (app.menuHidden - hidden));
    }
    /* the game over (session): the main player dies first, then the units; only the last death has
     * scope 'all', once, and each death says whether it was the player you controlled (sent before
     * the focus moves on); a background unit's death is 'unit' and not active */
    {
        const s = MB.scene(Object.assign({ players: 4 }, opt));
        MB.populate(s); s.step(2);
        const c = s.ctx as unknown as MbSceneCtx, ev: string[] = [];
        c.LMEvents.on('playerDied', (d) => { ev.push(d.slot + ':' + d.scope + ':' + (d.active ? 'a' : '-') + ':' + d.living); });
        c.lmSetMbUnit(0);
        s.kill(1); s.step(1);
        s.kill(4); s.step(1);
        s.kill(2); s.step(1);
        s.kill(3); s.step(1);
        s.player(3)!.unit!.terminate();
        check('game over after the main player died first: the last unit\'s death is the one scope all, the controlled ones are active',
            ev.join() === '4:unit:-:2,2:unit:a:1,3:all:a:0', ev.join());
    }
    /* a lost socket is no death: no menu while another player lives, the others' scores stay */
    {
        const s = MB.scene(Object.assign({ players: 3 }, opt));
        MB.populate(s); s.step(2);
        const c = s.ctx as unknown as MbSceneCtx, app = c.application;
        s.kill(1); s.step(1);
        const other = s.player(2)!.unit!;
        other.playerScore = 77;
        s.reconnect(3, { respawn: false }); s.step(1);
        check('a unit\'s socket drops while another one lives: no menu, the other unit\'s score kept', app.menuShown === 0 && other.playerScore === 77 && !c._lmMbDeathMenuAt);
    }
    /* the last living player's socket drops: the menu (there was none at all, also when it never
     * reconnected), and its spawn after the reconnect hides it as after a death */
    {
        const s = MB.scene(Object.assign({ players: 3 }, opt));
        MB.populate(s); s.step(2);
        const c = s.ctx as unknown as MbSceneCtx, app = c.application;
        s.kill(1); s.step(1); s.kill(2); s.step(1);
        const other = s.player(2)!.unit!;
        other.playerScore = 77;
        s.reconnect(3, { respawn: false }); s.step(1);
        const shown = app.menuShown, latch = !!c._lmMbDeathMenuAt, hidden = app.menuHidden;
        check('the last living unit\'s socket drops: the menu once, its latch set, the other unit\'s score kept', shown === 1 && latch && other.playerScore === 77, shown + ' latch ' + latch);
        s.respawn(3, undefined, { background: true }); s.step(1);
        check('    ... its spawn after the reconnect hides it and takes the focus', app.menuHidden - hidden === 1 && s.focus() === s.player(3)!.src && app.menuShown === 1,
            (app.menuHidden - hidden) + ' focus ' + s.focus());
    }
    /* the switch key with nothing alive does not spawn dead units (#106) and keeps the death menu;
     * explicit selection (mbSelectPlayer) picks the dead unit while keeping the menu until spawn,
     * and a captcha on that spawn (opcode 85: lmMbRemoveUnit) leaves no menu hidden */
    for (const how of ['spawn', 'captcha'] as const) {
        const s = MB.scene(Object.assign({ players: 3 }, opt));
        MB.populate(s); s.step(2);
        const c = s.ctx as unknown as MbSceneCtx, app = c.application;
        s.kill(1); s.step(1); s.kill(2); s.step(1); s.kill(3); s.step(1);
        const shown = app.menuShown, hidden = app.menuHidden, p2 = s.player(2)!;
        const sw = app.multiboxchange(); s.step(1);
        app.mbSelectPlayer(2); s.step(1);
        check('switch key, nothing alive (' + how + '): Tab skips dead units; explicit selection keeps the death menu (its latch set)',
            !sw && shown === 1 && app.menuHidden === hidden && s.focus() === p2.src && !!c._lmMbDeathMenuAt, shown + ' / ' + (app.menuHidden - hidden) + ' focus ' + s.focus());
        if (how === 'spawn') {
            s.respawn(2, undefined, { background: true }); s.step(1);
            check('    ... its spawn hides it', app.menuHidden - hidden === 1 && app.menuShown === 1 && s.focus() === p2.src, (app.menuHidden - hidden) + ' / ' + app.menuShown);
        } else {
            c.lmMbRemoveUnit(p2.unit as unknown as MbUnitObj, 'removed'); s.step(1);
            check('    ... a captcha removes it: the menu is shown again, nothing hidden', app.menuShown === 2 && app.menuHidden === hidden && s.focus() !== p2.src,
                app.menuShown + ' / ' + (app.menuHidden - hidden) + ' focus ' + s.focus());
        }
    }
    /* a dead unit removed while another player lives: no menu; with multibox off ('disabled') none either */
    {
        const s = MB.scene(Object.assign({ players: 3 }, opt));
        MB.populate(s); s.step(2);
        const c = s.ctx as unknown as MbSceneCtx, app = c.application;
        s.kill(2); s.step(1);
        c.lmMbRemoveUnit(s.player(2)!.unit as unknown as MbUnitObj, 'removed');
        s.kill(1); s.step(1); s.kill(3); s.step(1);
        const shown = app.menuShown;
        const t = MB.scene(Object.assign({ players: 2 }, opt));
        MB.populate(t); t.step(2);
        const tc = t.ctx as unknown as MbSceneCtx;
        t.kill(2); t.step(1); tc.legendmod.play = false;
        tc.lmMbRemoveUnit(t.player(2)!.unit as unknown as MbUnitObj, 'disabled');
        check('a dead unit removed while another player lives: no menu (the last death shows it once); \'disabled\': none',
            shown === 1 && tc.application.menuShown === 0, shown + ' / ' + tc.application.menuShown);
    }
    /* the switch key with two players (P1 alive, P2 dead): Tab skips dead P2 without spawning (#106);
     * with three players (P3 alive) Tab switches to living P3 and hides the menu */
    {
        const s = MB.scene(Object.assign({ players: 2 }, opt));
        MB.populate(s); s.step(2);
        const c = s.ctx as unknown as MbSceneCtx, app = c.application;
        s.kill(2); s.step(1);
        const rSt = { r2: 0, r32: 0 };
        const p2u = s.player(2)!.unit!;
        const r2Orig = p2u.respawn;
        p2u.respawn = function (this: unknown, ...args: unknown[]) { rSt.r2++; return (r2Orig as (...a: unknown[]) => void).apply(this, args); };
        const hidden = app.menuHidden;
        const sw = app.multiboxchange();
        check('switch key with dead P2 and no other living unit while P1 lives: no switch, no respawn, focus stays on P1',
            sw === false && rSt.r2 === 0 && p2u._lmUnitState === c.lmMbPlayers.ST.DEAD_IDLE && s.focus() === 0 && app.menuHidden === hidden && !c._lmMbDeathMenuAt,
            [sw, rSt.r2, p2u._lmUnitState, s.focus()].join());
        const s3 = MB.scene(Object.assign({ players: 3 }, opt));
        MB.populate(s3); s3.step(2);
        const c3 = s3.ctx as unknown as MbSceneCtx;
        s3.kill(2); s3.step(1);
        c3.lmSetMbUnit(0);
        const p32u = s3.player(2)!.unit!;
        const r32Orig = p32u.respawn;
        p32u.respawn = function (this: unknown, ...args: unknown[]) { rSt.r32++; return (r32Orig as (...a: unknown[]) => void).apply(this, args); };
        const h3 = c3.application.menuHidden;
        c3.application.multiboxchange();
        check('    ... with living P3 beside dead P2: switch key goes to P3, the menu goes, no latch',
            c3.application.menuHidden - h3 === 1 && !c3._lmMbDeathMenuAt && s3.focus() === s3.player(3)!.src && rSt.r32 === 0,
            [c3.application.menuHidden - h3, !!c3._lmMbDeathMenuAt, s3.focus(), rSt.r32].join());
    }
}
/* 5c. the roster in the stats HUD (application._lmMbRosterHtml / _lmMbRosterBind): a chip per open player
 * in slot order with its state and mass, the controlled one outlined, '+' until the capacity, 'x' on
 * P3 on; a click controls / adds / removes and never reaches the game */
{
    const rh = block(v4, '        _lmMbRosterHtml() {'), rb = block(v4, '        _lmMbRosterBind() {'), g1e = block(v4, 'function _lmG1e(s) {');
    if (!rh || !rb || !g1e) check('roster code found', false);
    else {
        const lst: Array<{ type: string; fn: (e: { target: unknown; stopPropagation(): void }) => void; capture: boolean }> = [], calls: string[] = [];
        const ctx: {
            console: { log(): void; warn(): void };
            Date: DateConstructor;
            toastr: Record<string, unknown>;
            window?: unknown;
            css?: string;
            document?: unknown;
            lmMbPlayers?: MbRegObj;
            spects?: unknown[];
            lmSetMbUnit?: (n: number) => void;
            defaultSettings?: Record<string, string> | undefined;
            defaultmapsettings?: { multiboxAmount: number };
            application?: MbAppObj;
        } = { console: { log: noop, warn: noop }, Date, toastr: {} };
        ctx.window = ctx;
        ctx.document = {
            head: { appendChild: (el: { textContent: string }) => { ctx.css = el.textContent; } },
            createElement: () => ({}),
            addEventListener: (type: string, fn: (e: { target: unknown; stopPropagation(): void }) => void, o?: boolean | { capture?: boolean }) =>
                lst.push({ type, fn, capture: o === true || !!(o && o.capture) })
        };
        vm.createContext(ctx);
        vm.runInContext(v4.slice(a, b) + '\n' + g1e + '\nfunction lmT(k) { return k; }\n' + v4.slice(v4.indexOf('var LM_MB_RING_DEFAULT_COLORS'), v4.indexOf('var LM_MB_RING_SIZE', v4.indexOf('var LM_MB_RING_DEFAULT_COLORS'))) + '\n' +
            ['function lmMultiboxControlledPlayer('].map((m) => block(v4, m)).join('\n') + '\n' +
            'var defaultmapsettings = window.defaultmapsettings = { multiboxAmount: 4 };\n' +
            'var legendmod = window.legendmod = { play: true, playerMass: 1234.4, multiBoxPlayerExists: true };\n' +
            'var application = window.application = {' + rh + ',\n' + rb + ',\n mbSelectPlayer(s) { calls.push("sel" + s); }, mbAddPlayer() { calls.push("add"); }, mbRemovePlayer(s) { calls.push("rm" + s); } };', Object.assign(ctx, { calls }));
        const reg = ctx.lmMbPlayers!, mk = (n: number, active: boolean | null) => {
            const r = reg.reserve();
            const u = { number: n, player: true, slotId: r.slotId, slotEpoch: r.slotEpoch, active, playerMass: 500, socket: {}, connectionOpened: true, _lmSpawnedOnce: active !== null } as unknown as MbUnitObj;
            reg.attach(u); ctx.spects!.push(u); return u;
        };
        mk(16, true); mk(3, false);
        ctx.lmSetMbUnit!(16);
        const h = ctx.application!._lmMbRosterHtml();
        const chips = [...h.matchAll(/data-lm-mb-slot="(\d)"/g)].map((m) => m[1]).join();
        check('roster: P1 P2 P3 in slot order, P2 (controlled) outlined, its mass, P3 dead', chips === '1,2,3' && /lm-mb-alive lm-mb-sel" data-lm-mb-slot="2"/.test(h) && /P2<\/b> 500/.test(h) &&
            /lm-mb-dead" data-lm-mb-slot="3"/.test(h) && /P1<\/b> 1234/.test(h), chips);
        check('    ... the slot colours (one palette), x only on P3, + below the capacity (4)', /border-color:#00E5FF/.test(h) && /border-color:#A855F7/.test(h) &&
            (h.match(/data-lm-mb-rm/g) || []).length === 1 && /data-lm-mb-rm="3"/.test(h) && /data-lm-mb-add/.test(h));
        /* the colours chosen in the theme (Theme > Basic theming), read through lmMbSlotColor as the ring */
        const keepTheme = ctx.defaultSettings;
        ctx.defaultSettings = { mbRingColorP2: '#0a1b2c', mbRingColorP3: 'rgb(1,2,3)' };
        const hTheme = ctx.application!._lmMbRosterHtml();
        ctx.defaultSettings = keepTheme;
        check('    ... the slot colour chosen in the theme (P2), the default for an invalid one (P3)', /border-color:#0a1b2c/.test(hTheme) && /color:#0a1b2c">P2/.test(hTheme) && /border-color:#A855F7/.test(hTheme), hTheme);
        mk(9, null);
        const h2 = ctx.application!._lmMbRosterHtml();
        check('    ... a unit still connecting; at the capacity no +', /lm-mb-connecting" data-lm-mb-slot="4"/.test(h2) && !/data-lm-mb-add/.test(h2));
        ctx.defaultmapsettings!.multiboxAmount = 2;
        const hLow = ctx.application!._lmMbRosterHtml();
        ctx.defaultmapsettings!.multiboxAmount = 4;
        check('    ... the maximum lowered below the players open: every player keeps its chip, no +', (hLow.match(/data-lm-mb-slot=/g) || []).length === 4 && !/data-lm-mb-add/.test(hLow));
        check('    ... texts from the packs (state and Remove / Add titles)', /game1\.hud\.mbAlive/.test(h) && /game1\.hud\.mbDead/.test(h) && /game1\.hud\.mbRemove/.test(h) && /game1\.hud\.mbAdd/.test(h));
        const at = (attrs: Record<string, string>) => ({ closest: (sel: string) => { const m = /^\[([\w-]+)\]$/.exec(sel); return sel === '.lm-mb-chip' || (m && m[1] in attrs) ? { getAttribute: (k2: string) => attrs[k2], hasAttribute: (k2: string) => k2 in attrs } : null; } });
        const fire = (type: string, attrs: Record<string, string>): boolean => {
            const st = { stopped: false };
            lst.filter((l) => l.type === type).forEach((l) => l.fn({ target: at(attrs), stopPropagation() { st.stopped = true; } }));
            return st.stopped;
        };
        const stop = fire('mousedown', { 'data-lm-mb-slot': '3' }) && fire('touchstart', { 'data-lm-mb-slot': '3' });
        fire('click', { 'data-lm-mb-slot': '3' }); fire('click', { 'data-lm-mb-add': '1' }); fire('click', { 'data-lm-mb-slot': '3', 'data-lm-mb-rm': '3' });
        check('roster click: select / add / remove, the press stopped before the game (mouse and touch), one style', stop && calls.join() === 'sel3,add,rm3' &&
            lst.every((l) => l.capture) && /pointer-events:auto/.test(ctx.css || ''), calls.join());
        ctx.application!._lmMbRosterHtml();
        check('    ... the listeners are added once', lst.filter((l) => l.type === 'click').length === 1);
        /* a choice that waits (handoff 2026-11-28 section 2): the chip of the player chosen is marked
         * apart from the one controlled */
        ctx.lmSetMbUnit!(0);
        const pu = ctx.lmMbPlayers!.get(3)!;
        pu._lmWantFocusAt = Date.now(); pu._lmFocusOnSpawn = true;
        const hp = ctx.application!._lmMbRosterHtml();
        pu._lmWantFocusAt = 0; pu._lmFocusOnSpawn = false;
        const hq = ctx.application!._lmMbRosterHtml();
        check('roster: the dead P3 chosen while P1 plays (the choice waits): P1 outlined as controlled, P3 marked pending; none once it ends',
            /lm-mb-sel" data-lm-mb-slot="1"/.test(hp) && /lm-mb-pend" data-lm-mb-slot="3"/.test(hp) && !/lm-mb-pend"/.test(hq) && /lm-mb-pend\{/.test(ctx.css || ''), hp);
        ctx.lmSetMbUnit!(16);
        /* the stats HUD's [MB n/m]: n the slot of the player you control (not its connection number + 1),
         * m the players open, in that slot's colour */
        const lbl = block(v4, 'if (window.multiboxPlayerEnabled || legendmod.multiBoxPlayerExists) {', v4.indexOf('/* [MB slot/players]'));
        if (!lbl) check('[MB n/m] label code found', false);
        else {
            const label = (): string => String(vm.runInContext('(function () { var t = "";\n' + lbl + '\nreturn t; })()', ctx)).replace(/<[^>]+>/g, '').replace(' | ', '');
            const colour = (): string => /color:(#[0-9A-F]+)/i.exec(String(vm.runInContext('(function () { var t = "";\n' + lbl + '\nreturn t; })()', ctx)))![1];
            ctx.lmSetMbUnit!(9);
            const l4 = label(), c4 = colour();
            ctx.lmSetMbUnit!(3);
            const l3 = label();
            ctx.lmSetMbUnit!(0);
            const l1 = label(), c1 = colour();
            check('[MB n/m]: the slot you control / the players open (unit 9 in slot 4: MB 4/4, unit 3: MB 3/4, P1: MB 1/4), in the slot colour',
                l4 === '[MB 4/4]' && l3 === '[MB 3/4]' && l1 === '[MB 1/4]' && c4 === '#10B981' && c1 === '#FF2FD6', [l4, l3, l1, c4, c1].join());
        }
        /* the 'x' on P2 once it is the only other player: multibox off (mbDisable), not Remove */
        ctx.application!.mbDisable = () => { calls.push('off'); };
        calls.length = 0;
        ctx.application!.mbRemovePlayer = (s) => { calls.push('rm' + s); return true; };
        [...ctx.lmMbPlayers!.ordered].filter((u) => u.slotId >= 3).forEach((u) => { ctx.lmMbPlayers!.release(u.slotId, u.slotEpoch); ctx.spects!.splice(ctx.spects!.indexOf(u), 1); });
        const h3 = ctx.application!._lmMbRosterHtml();
        check('roster, P2 the only other player: its x is multibox off (title from the packs), no Remove x', /data-lm-mb-slot="2"[^]*data-lm-mb-off="1"/.test(h3) &&
            /game1\.hud\.mbOff/.test(h3) && !/data-lm-mb-rm/.test(h3) && (h3.match(/lm-mb-x/g) || []).length === 1, h3);
        check('    ... with P3 open P2 has no x (as before)', !/data-lm-mb-off/.test(h) && !/data-lm-mb-off/.test(h2));
        fire('click', { 'data-lm-mb-slot': '2', 'data-lm-mb-off': '1' });
        check('    ... its click turns multibox off (nothing selected or removed)', calls.join() === 'off', calls.join());
    }
}
/* 5c-MB3. the roster in its own box (#lm-mb-roster, application._lmMbRosterBox / _lmMbRosterPaint) under
 * the stats line, moved by its handle (_lmMbRosterDrag): kept on the screen, nothing of the drag reaches
 * the game, the place saved in the HUD layout through the real HUD editor (ogario/modules/hudeditor.js
 * LMHudEditor.place), a double click on the handle puts it back (_lmMbRosterReset), a locked box stays */
{
    const names = ['        _lmMbRosterHtml() {', '        _lmMbRosterBind() {', '        _lmMbRosterBox() {', '        _lmMbRosterPaint(h) {', '        _lmMbRosterDrag(e) {',
        '        _lmMbRosterAction(target) {', '        _lmMbRosterTapValid(k) {', '        _lmMbRosterTapCancel() {', '        _lmMbRosterTapCommit(k) {',
        '        _lmMbRosterReset() {', '        _lmMbRosterFree() {'];
    const ms = names.map((n) => block(v4, n)), g1e = block(v4, 'function _lmG1e(s) {');
    const heSrc = read(_lmResolvePath('ogario/modules/' + ('hudeditor.js')));
    if (ms.some((m) => !m) || !g1e) check('MB3 roster box code found (' + names.filter((_n, i) => !ms[i]).join(' ').trim() + ')', false);
    else {
        interface FakeStyle {
            left?: string; top?: string; display?: string; transform?: string;
            setProperty(k: string, v: string, p?: string): void;
            removeProperty(k: string): void;
            getPropertyValue(k: string): string;
            getPropertyPriority(k: string): string;
            [k: string]: unknown;
        }
        interface FakeBoxEl {
            tag: string;
            style: FakeStyle;
            prio: Record<string, string>;
            dataset: Record<string, string>;
            children: FakeBoxEl[];
            parentNode: FakeBoxEl | null;
            id: string;
            className: string;
            title: string;
            innerHTML: string;
            textContent: string;
            offsetWidth: number;
            offsetHeight: number;
            firstChild?: FakeBoxEl;
            lastChild?: FakeBoxEl;
            appendChild(c: FakeBoxEl): FakeBoxEl;
            removeChild(c: FakeBoxEl): void;
            getBoundingClientRect(): { left: number; top: number; width: number; height: number; right: number; bottom: number };
        }
        const winL: Array<{ t: string; fn: (e: unknown) => void; cap: unknown }> = [];
        const docL: Array<{ type: string; fn: (e: unknown) => void }> = [];
        const timers: Array<() => void> = [];
        const store: Record<string, string> = {};
        const mkEl = (tag: string): FakeBoxEl => {
            const prio: Record<string, string> = {};
            const style: FakeStyle = {
                setProperty: (k2, v, p) => { style[k2] = v; prio[k2] = p || ''; },
                removeProperty: (k2) => { delete style[k2]; delete prio[k2]; },
                getPropertyValue: (k2) => String(style[k2] || ''),
                getPropertyPriority: (k2) => prio[k2] || ''
            };
            const el: FakeBoxEl = {
                tag, style, prio, dataset: {}, children: [], parentNode: null, id: '', className: '', title: '', innerHTML: '', textContent: '', offsetWidth: 200, offsetHeight: 24,
                appendChild(c) { c.parentNode = el; el.children.push(c); return c; },
                removeChild(c) { el.children = el.children.filter((x) => x !== c); c.parentNode = null; },
                getBoundingClientRect() { const l = parseFloat(style.left || '') || 0, t = parseFloat(style.top || '') || 0, w = el.offsetWidth; return { left: l, top: t, width: w, height: 24, right: l + w, bottom: t + 24 }; }
            };
            if (tag === 'div') { el.firstChild = mkEl('span'); el.lastChild = mkEl('i'); }
            return el;
        };
        const head = mkEl('head'), host = mkEl('overlays');
        let statsShown = true;
        const statsHUD = { getClientRects: () => (statsShown ? [1] : []), getBoundingClientRect: () => ({ left: 10, top: 10, right: 310, bottom: 34, width: 300, height: 24 }) };
        const doc = {
            head, documentElement: { clientWidth: 1280, clientHeight: 720 }, hidden: false, createElement: mkEl,
            addEventListener: (type: string, fn: (e: unknown) => void) => docL.push({ type, fn }),
            getElementById: (id: string) => (id === 'overlays-hud' ? host : id === 'lm-hud-layout' ? head.children.find((e) => e.id === id) || null : null),
            querySelector: (sel: string) => (sel === '#lm-mb-roster' ? host.children.find((e) => e.id === 'lm-mb-roster') || null : null), querySelectorAll: () => []
        };
        interface HudEditorApi {
            owns(k: string): boolean;
            place: (...a: unknown[]) => boolean;
            refreshNow(): void;
            _internal: { reset(): void };
        }
        const ctx: {
            console: { log(): void; warn(): void }; Date: DateConstructor; Math: Math; JSON: JSON; Object: ObjectConstructor; Array: ArrayConstructor;
            Number: NumberConstructor; String: StringConstructor; isFinite: typeof isFinite; toastr: Record<string, unknown>;
            document: typeof doc; innerWidth: number; innerHeight: number;
            localStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
            setTimeout: (f: () => void) => number; clearTimeout: () => void; setInterval: () => number; clearInterval: () => void;
            requestAnimationFrame: (f: () => void) => number;
            addEventListener: (t: string, fn: (e: unknown) => void, cap?: unknown) => void;
            removeEventListener: (t: string, fn: (e: unknown) => void) => void;
            window?: unknown;
            application?: MbAppObj;
            lmMbPlayers?: MbRegObj;
            spects?: unknown[];
            LMHudEditor?: HudEditorApi;
        } = {
            console: { log: noop, warn: noop }, Date, Math, JSON, Object, Array, Number, String, isFinite, toastr: {}, document: doc, innerWidth: 1280, innerHeight: 720,
            localStorage: { getItem: (k2) => (k2 in store ? store[k2] : null), setItem: (k2, v) => { store[k2] = String(v); }, removeItem: (k2) => { delete store[k2]; } },
            setTimeout: (f) => { timers.push(f); return timers.length; }, clearTimeout: noop, setInterval: () => 1, clearInterval: noop, requestAnimationFrame: (f) => { f(); return 0; },
            addEventListener: (t, fn, cap) => { winL.push({ t, fn, cap }); }, removeEventListener: (t, fn) => { const i = winL.findIndex((l) => l.t === t && l.fn === fn); if (i >= 0) winL.splice(i, 1); }
        };
        ctx.window = ctx;
        vm.createContext(ctx);
        vm.runInContext(heSrc, ctx);
        vm.runInContext(v4.slice(a, b) + '\n' + g1e + '\nfunction lmT(k) { return k; }\n' + v4.slice(v4.indexOf('var LM_MB_RING_DEFAULT_COLORS'), v4.indexOf('var LM_MB_RING_SIZE', v4.indexOf('var LM_MB_RING_DEFAULT_COLORS'))) + '\n' +
            block(v4, 'function lmMultiboxControlledPlayer(') + '\n' +
            'var defaultmapsettings = window.defaultmapsettings = { multiboxAmount: 4 };\n' +
            'var legendmod = window.legendmod = { play: true, playerMass: 1234.4, multiBoxPlayerExists: true };\n' +
            'var application = window.application = {' + ms.join(',\n') + ',\n mbSelectPlayer() { }, mbAddPlayer() { }, mbRemovePlayer() { } };', ctx);
        const app = ctx.application!, reg = ctx.lmMbPlayers!;
        app.statsHUD = statsHUD;
        const r0 = reg.reserve(); const u = { number: 3, player: true, slotId: r0.slotId, slotEpoch: r0.slotEpoch, active: true, playerMass: 500, socket: {}, connectionOpened: true, _lmSpawnedOnce: true };
        reg.attach(u); ctx.spects!.push(u);
        const paint = (): void => app._lmMbRosterPaint(app._lmMbRosterHtml());
        paint();
        const box = host.children.find((e) => e.id === 'lm-mb-roster')!;
        check('MB3 roster box: its own box in #overlays-hud (the stats line\'s classes), the chips and a handle, under the stats line (10 px, 34 + 2 px)',
            !!box && (box as unknown) === app._lmMbRosterEl && /\bhud\b/.test(box.className) && /stats-hud-color/.test(box.className) && /data-lm-mb-slot="2"/.test(box.lastChild!.innerHTML) &&
            /lm-mb-grip/.test(box.innerHTML) && box.firstChild!.title === 'game1.hud.mbMove' && box.style.display === 'block' && box.style.left === '10px' && box.style.top === '36px',
            box && [box.style.left, box.style.top, box.style.display].join());
        statsShown = false; paint();
        const hid = box.style.display;
        statsShown = true; paint();
        check('    ... hidden while the stats line is (a phone until its stats are tapped), back with it; one box', hid === 'none' && box.style.display === 'block' && host.children.length === 1);
        const grip = box.firstChild!;
        interface SimEv {
            type: string; clientX: number; clientY: number; button: number; cancelable: boolean; target: unknown; stopped: boolean;
            pointerId?: number; pointerType?: string;
            stopPropagation(): void; preventDefault(): void;
        }
        const ev = (type: string, x: number, y: number, target?: unknown): SimEv => ({
            type, clientX: x, clientY: y, button: 0, cancelable: true, target: target || {}, stopped: false,
            stopPropagation() { this.stopped = true; }, preventDefault() { }
        });
        const onDoc = (e: SimEv): SimEv => { docL.filter((l) => l.type === e.type).forEach((l) => l.fn(e)); return e; };
        const onWin = (e: SimEv): SimEv => { winL.filter((l) => l.t === e.type).slice().forEach((l) => l.fn(e)); return e; };
        const gripT = { closest: (sel: string) => (sel === '.lm-mb-grip' ? grip : null) };
        const down = onDoc(ev('pointerdown', 50, 20, gripT)), md = onDoc(ev('mousedown', 50, 20, gripT));
        const moves = [onWin(ev('pointermove', 51, 21)), onWin(ev('mousemove', 51, 21))];
        const still = box.style.left === '10px';
        onWin(ev('pointermove', 5000, 5000));
        const clamped = [box.style.left, box.style.top].join();
        /* the press was 40 px right of the box's left edge and 16 px above its top */
        const mv = onWin(ev('pointermove', 1100, 100)), mm = onWin(ev('mousemove', 1100, 100)), tm = onWin(ev('touchmove', 1100, 100));
        check('    ... the handle: the press, every move of its mouse kept from the game (a touch move elsewhere is another finger: GP-13); under 4 px it stays, then it follows the pointer, kept on the screen (' + clamped + ')',
            down.stopped && md.stopped && moves.every((e) => e.stopped) && still && clamped === '1080px,696px' && mv.stopped && mm.stopped && !tm.stopped &&
            box.style.left === '1060px' && box.style.top === '116px' && box.prio.left === 'important', [box.style.left, box.style.top].join());
        const upE = onWin(ev('pointerup', 1100, 100)), lateUp = onWin(ev('mouseup', 1100, 100));
        interface LayoutJson { name: string; c: { mbRoster?: Record<string, unknown> } }
        const L = JSON.parse(store.lmHudLayouts || 'null') as { list: LayoutJson[]; active: string } | null;
        const act = L && L.list.find((l) => l.name === L.active);
        const css = ((head.children.find((e) => e.id === 'lm-hud-layout') || {}) as { textContent?: string }).textContent || '';
        check('    ... released: the place saved in the active HUD layout (a new "Custom"), drawn by its stylesheet, the inline place dropped; the release kept from the game',
            upE.stopped && lateUp.stopped && !!act && JSON.stringify(act.c.mbRoster) === JSON.stringify({ h: 'r', x: 20, v: 't', y: 116, s: 1 }) && ctx.LMHudEditor!.owns('mbRoster') &&
            css.includes('#lm-mb-roster{') && box.style.left === undefined && box.style.transform === undefined && !app._lmMbRosterHeld,
            JSON.stringify(act && act.c) + ' ' + box.style.left);
        paint();
        const keep = box.style.left === undefined && box.style.top === undefined;
        timers.splice(0).forEach((f) => f());
        const after = onWin(ev('pointermove', 10, 10));
        check('    ... the layout keeps it there (the stats line no longer places it); after the release the game gets its moves again', keep && !after.stopped &&
            winL.every((l) => !/^(pointer|mouse|touch)/.test(l.t)), winL.map((l) => l.t).join());
        const tap = (): void => { onDoc(ev('pointerdown', 1100, 320, gripT)); onWin(ev('pointerup', 1100, 320)); };
        tap(); tap();
        const L2 = JSON.parse(store.lmHudLayouts) as { list: LayoutJson[]; active: string };
        check('    ... a double click on the handle: out of the layout, under the stats line again', !ctx.LMHudEditor!.owns('mbRoster') && !('mbRoster' in L2.list.find((l) => l.name === L2.active)!.c) &&
            box.style.left === '10px' && box.style.top === '36px', [box.style.left, box.style.top].join());
        timers.splice(0).forEach((f) => f());
        store.lmHudLayouts = JSON.stringify({ active: 'Mine', list: [{ name: 'Mine', c: { mbRoster: { h: 'l', x: 9, v: 't', y: 9, s: 1, lock: true } } }] });
        ctx.LMHudEditor!._internal.reset();
        const n0 = winL.length;
        onDoc(ev('pointerdown', 20, 20, gripT));
        onWin(ev('pointermove', 600, 300));
        check('    ... a box locked in the HUD editor does not move', winL.length === n0 && !app._lmMbRosterHeld && (JSON.parse(store.lmHudLayouts) as { list: Array<{ c: { mbRoster: { x: number } } }> }).list[0].c.mbRoster.x === 9);
        /* GP-13 (MB-UI-02): the drag is the gesture of the pointer that pressed the handle. Another
         * finger neither moves nor ends it and keeps its events; the release saves once; afterwards
         * only that gesture's own mouse / touch copies of the release are kept from the game; a
         * cancel, a lost capture, the window's blur, a hidden page or a hidden box end it without a
         * save or a tap and put the box back; every listener goes, and the next drag works */
        store.lmHudLayouts = JSON.stringify({ active: 'Mine', list: [{ name: 'Mine', c: { mbRoster: { h: 'l', x: 9, v: 't', y: 9, s: 1 } } }] });
        ctx.LMHudEditor!._internal.reset();
        const placeSt = { places: 0 };
        const place0 = ctx.LMHudEditor!.place;
        ctx.LMHudEditor!.place = function (this: unknown, ...args: unknown[]) { placeSt.places++; return place0.apply(this, args); };
        const pe = (type: string, x: number, y: number, id: number, pt: string, target?: unknown): SimEv => Object.assign(ev(type, x, y, target), { pointerId: id, pointerType: pt });
        const drag = (): number => winL.filter((l) => /^(pointer|mouse|touch|lostpointer|blur|visibility)/.test(l.t)).length;
        const tails = (): number => { timers.splice(0).forEach((f) => f()); return drag(); };
        const saved = (): string => JSON.stringify((JSON.parse(store.lmHudLayouts) as { list: Array<{ c: { mbRoster?: unknown } }> }).list[0].c.mbRoster);
        tails();
        onDoc(pe('pointerdown', 20, 20, 1, 'touch', gripT));
        onWin(pe('pointermove', 400, 200, 1, 'touch', gripT));
        const atA = [box.style.left, box.style.top].join();
        const bMv = onWin(pe('pointermove', 900, 600, 2, 'touch')), bUp = onWin(pe('pointerup', 900, 600, 2, 'touch')), bCn = onWin(pe('pointercancel', 900, 600, 2, 'touch'));
        const bTm = onWin(ev('touchmove', 900, 600)), bTe = onWin(ev('touchend', 900, 600)), aTm = onWin(ev('touchmove', 400, 200, gripT));
        check('GP-13 roster drag: a second finger neither moves nor ends the drag, its pointer and touch events reach the game; the first finger\'s own touch moves do not (' + atA + ')',
            !bMv.stopped && !bUp.stopped && !bCn.stopped && !bTm.stopped && !bTe.stopped && aTm.stopped && !!app._lmMbRosterHeld && [box.style.left, box.style.top].join() === atA && placeSt.places === 0);
        onWin(pe('pointermove', 500, 300, 1, 'touch', gripT));
        const aUp = onWin(pe('pointerup', 500, 300, 1, 'touch', gripT)), aUp2 = onWin(pe('pointerup', 500, 300, 1, 'touch', gripT));
        const ownTe = onWin(ev('touchend', 500, 300, gripT)), ownMu = onWin(ev('mouseup', 500, 300, gripT)), otherMu = onWin(ev('mouseup', 900, 600)), otherTe = onWin(ev('touchend', 900, 600));
        check('    ... the first finger\'s release saves the place once; its own touchend / mouse copy is kept from the game, another release is not (' + saved() + ')',
            aUp.stopped && !aUp2.stopped && placeSt.places === 1 && !app._lmMbRosterHeld && ownTe.stopped && ownMu.stopped && !otherMu.stopped && !otherTe.stopped &&
            (JSON.parse(saved()) as { x: number }).x !== 9, 'places ' + placeSt.places);
        const n2 = tails();
        onDoc(pe('pointerdown', 470, 290, 7, 'mouse', gripT));
        onWin(pe('pointermove', 600, 400, 7, 'mouse'));
        const mUp = onWin(pe('pointerup', 600, 400, 7, 'mouse')), mCopy = onWin(ev('mouseup', 600, 400)), mDown = onWin(ev('mousedown', 50, 50)), mLater = onWin(ev('mouseup', 50, 50));
        check('    ... a mouse drag: its one mouseup copy is kept from the game, the next press and release are not (no 400 ms swallow)',
            mUp.stopped && mCopy.stopped && !mDown.stopped && !mLater.stopped && placeSt.places === 2 && n2 === 0, 'places ' + placeSt.places + ' left ' + n2);
        tails();
        const placed = saved(), ends: string[] = [];
        const endBy = (name: string, fire: () => void): void => {
            onDoc(pe('pointerdown', 590, 390, 3, 'touch', gripT));
            onWin(pe('pointermove', 100, 100, 3, 'touch', gripT));
            const moved = box.style.left !== undefined;
            fire();
            ends.push(name + ':' + [moved, !app._lmMbRosterHeld, box.style.left === undefined && box.style.transform === undefined, drag()].join('/'));
        };
        endBy('cancel', () => onWin(pe('pointercancel', 100, 100, 3, 'touch', gripT)));
        endBy('lostcapture', () => onWin(pe('lostpointercapture', 100, 100, 3, 'touch', gripT)));
        endBy('blur', () => onWin(ev('blur', 0, 0, vm.runInContext('window', ctx))));
        endBy('hidden', () => { doc.hidden = true; onWin(ev('visibilitychange', 0, 0, doc)); doc.hidden = false; });
        endBy('boxhidden', () => { statsShown = false; paint(); statsShown = true; });
        onDoc(pe('pointerdown', 590, 390, 4, 'touch', gripT)); onWin(ev('blur', 0, 0, {}));
        const fBlur = !!app._lmMbRosterHeld;
        onWin(pe('pointercancel', 0, 0, 4, 'touch', gripT));
        check('    ... cancel, lost capture, window blur, hidden page, hidden box: the drag ends, the box back where it was, nothing saved, every listener gone; a field\'s blur does not end it (' + ends.join(' ') + ')',
            ends.length === 5 && ends.every((s) => /:true\/true\/true\/0$/.test(s)) && placeSt.places === 2 && saved() === placed && fBlur && !app._lmMbRosterHeld);
        const tapG = (id: number): void => { onDoc(pe('pointerdown', 590, 390, id, 'touch', gripT)); onWin(pe('pointerup', 590, 390, id, 'touch', gripT)); };
        tapG(5); onDoc(pe('pointerdown', 590, 390, 6, 'touch', gripT)); onWin(pe('pointercancel', 590, 390, 6, 'touch', gripT)); tapG(8);
        const kept = ctx.LMHudEditor!.owns('mbRoster');
        tapG(9);
        check('    ... a cancelled press is no tap of a double tap; two taps still put the box back', kept && !ctx.LMHudEditor!.owns('mbRoster') && placeSt.places === 3, 'places ' + placeSt.places);
        tails();
        onDoc(pe('pointerdown', 20, 40, 11, 'mouse', gripT)); onWin(pe('pointermove', 300, 300, 11, 'mouse')); onWin(pe('pointerup', 300, 300, 11, 'mouse'));
        check('    ... and the next drag works and saves', placeSt.places === 4 && ctx.LMHudEditor!.owns('mbRoster') && tails() === 0, 'places ' + placeSt.places);
        ctx.LMHudEditor!.place = place0;
        /* GP-13 (MB-UI-02): a placed box stays on the screen when it gets wider (players added, more
         * mass digits, the HUD scale) or the screen narrower (resize, rotation), and goes back to its
         * saved place when there is room again. A HUD layout's place: re-clamped by the editor at the
         * next paint (not on its 1 s check, stopped here); the handle's own place (_lmMbRosterAt, no
         * layout took it): clamped by the paint itself. Six chips too wide: they wrap */
        store.lmHudLayouts = JSON.stringify({ active: 'Mine', list: [{ name: 'Mine', c: { mbRoster: { h: 'l', x: 1000, v: 't', y: 50, s: 1 } } }] });
        ctx.LMHudEditor!._internal.reset();
        ctx.LMHudEditor!.refreshNow();
        paint();
        const lcss = (): string => ((head.children.find((e) => e.id === 'lm-hud-layout') || {}) as { textContent?: string }).textContent || '';
        const at0 = /left:1000px/.test(lcss());
        box.offsetWidth = 400; paint();
        const wide = /left:880px/.test(lcss());
        box.offsetWidth = 200; paint();
        const back = /left:1000px/.test(lcss());
        check('GP-13 roster: a HUD layout place (left 1000 px) re-clamped as soon as the box is wider (400 px: 880 px), back at 1000 px when it is narrow again; the layout unchanged',
            at0 && wide && back && (JSON.parse(store.lmHudLayouts) as { list: Array<{ c: { mbRoster: { x: number } } }> }).list[0].c.mbRoster.x === 1000, lcss());
        store.lmHudLayouts = JSON.stringify({ active: '', list: [] });
        ctx.LMHudEditor!._internal.reset();
        ctx.LMHudEditor!.refreshNow();
        const placeOff = ctx.LMHudEditor!.place;
        ctx.LMHudEditor!.place = () => false;
        tails();
        paint();
        onDoc(pe('pointerdown', 20, 40, 12, 'mouse', gripT)); onWin(pe('pointermove', 1270, 300, 12, 'mouse')); onWin(pe('pointerup', 1270, 300, 12, 'mouse'));
        ctx.LMHudEditor!.place = placeOff;
        const own = JSON.stringify(app._lmMbRosterAt), atL = [box.style.left, box.style.top].join();
        box.offsetWidth = 400; paint();
        const wider = [box.style.left, box.style.top, box.prio.left].join();
        box.offsetWidth = 200; paint();
        const narrow = [box.style.left, box.style.top].join();
        ctx.innerWidth = 800; ctx.innerHeight = 200; paint();
        const turned = [box.style.left, box.style.top].join();
        ctx.innerWidth = 1280; ctx.innerHeight = 720; paint();
        check('    ... the handle\'s own place (no layout): wider 880 px, narrow again 1080 px, a smaller screen (800 x 200) 600 / 176 px, the big one again 1080 / 296 px (' + [atL, wider, narrow, turned].join(' | ') + ')',
            own === '{"left":1080,"top":296}' && atL === '1080px,296px' && wider === '880px,296px,important' && narrow === atL && turned === '600px,176px' && [box.style.left, box.style.top].join() === atL &&
            JSON.stringify(app._lmMbRosterAt) === own);
        const rcss = ((head.children.find((e) => e.id === 'lm-mb-roster-css') || {}) as { textContent?: string }).textContent || '';
        check('    ... six chips wider than the screen wrap inside it (the box at most the screen wide, the chips one by one)',
            /#lm-mb-roster\{[^}]*width:max-content[^}]*max-width:100vw/.test(rcss) && /#lm-mb-roster \.lm-mb-roster\{[^}]*white-space:normal/.test(rcss) && /\.lm-mb-chip\{[^}]*white-space:nowrap/.test(rcss), rcss.slice(0, 80));
        app._lmMbRosterReset();
        /* MB-M18: mobile roster touch transaction with real parent/contains/closest/elementFromPoint DOM nodes */
        {
            interface MobNode {
                tagName: string;
                style: Record<string, string>;
                attrs: Record<string, string>;
                children: MobNode[];
                parentNode: MobNode | null;
                _vis: boolean;
                id?: string;
                className?: string;
                firstChild?: MobNode;
                lastChild?: MobNode;
                innerHTML?: string;
                setAttribute(k: string, v: string): void;
                getAttribute(k: string): string | null;
                hasAttribute(k: string): boolean;
                appendChild(c: MobNode): MobNode;
                removeChild(c: MobNode): void;
                contains(other: MobNode | null): boolean;
                closest(sel: string): MobNode | null;
                getClientRects(): unknown[];
                getBoundingClientRect(): { left: number; top: number; width: number; height: number; right: number; bottom: number };
            }
            const mDocL: Array<{ type: string; fn: (e: unknown) => void }> = [], mWinL: Array<{ type: string; fn: (e: unknown) => void }> = [], mCalls: string[] = [];
            const mkNode = (tag: string, attrs?: Record<string, string>): MobNode => {
                const style: Record<string, string> = {}, children: MobNode[] = [];
                const node: MobNode = {
                    tagName: tag, style, attrs: Object.assign({}, attrs || {}), children, parentNode: null, _vis: true,
                    setAttribute(k2, v) { node.attrs[k2] = String(v); },
                    getAttribute(k2) { return k2 in node.attrs ? node.attrs[k2] : null; },
                    hasAttribute(k2) { return k2 in node.attrs; },
                    appendChild(c) { c.parentNode = node; children.push(c); return c; },
                    removeChild(c) { const idx = children.indexOf(c); if (idx >= 0) children.splice(idx, 1); c.parentNode = null; },
                    contains(other) { for (let cur: MobNode | null = other; cur; cur = cur.parentNode) if (cur === node) return true; return false; },
                    closest(sel) {
                        const cls = sel.startsWith('.') ? sel.slice(1) : null;
                        const att = !cls && /^\[([^\]]+)\]$/.exec(sel);
                        for (let cur: MobNode | null = node; cur; cur = cur.parentNode) {
                            if (cls && String(cur.className || '').split(/\s+/).includes(cls)) return cur;
                            if (att && cur.attrs && att[1] in cur.attrs) return cur;
                        }
                        return null;
                    },
                    getClientRects() { return node._vis && style.display !== 'none' ? [{ left: 0, top: 0, width: 100, height: 44 }] : []; },
                    getBoundingClientRect() { return { left: 10, top: 10, width: 200, height: 44, right: 210, bottom: 54 }; }
                };
                return node;
            };
            const mHead = mkNode('HEAD'), mHost = mkNode('DIV');
            const mBox = mkNode('DIV'); mBox.id = 'lm-mb-roster';
            const mGrip = mkNode('SPAN'); mGrip.className = 'lm-mb-grip';
            const mWrap = mkNode('DIV'); mWrap.className = 'lm-mb-chips';
            const wrState = { innerWrites: 0, rawH: '' };
            Object.defineProperty(mWrap, 'innerHTML', {
                get() { return wrState.rawH; },
                set(v) { wrState.rawH = String(v); wrState.innerWrites++; }
            });
            mBox.appendChild(mGrip); mBox.appendChild(mWrap); mBox.firstChild = mGrip; mBox.lastChild = mWrap; mHost.appendChild(mBox);
            let hitTarget: MobNode | null = null;
            const mDoc = {
                head: mHead, documentElement: { clientWidth: 1280, clientHeight: 720 }, hidden: false,
                createElement: (t: string) => mkNode(t),
                getElementById: (id: string) => (id === 'overlays-hud' ? mHost : null),
                elementFromPoint: () => hitTarget,
                addEventListener: (type: string, fn: (e: unknown) => void) => mDocL.push({ type, fn })
            };
            const mCtx: {
                console: { log(): void; warn(): void }; Date: DateConstructor; Math: Math; Object: ObjectConstructor; Array: ArrayConstructor; Number: NumberConstructor; String: StringConstructor; isFinite: typeof isFinite; toastr: Record<string, unknown>;
                document: typeof mDoc; innerWidth: number; innerHeight: number; LM_IS_MOBILE: boolean; lmIsEmulatedMouse: () => boolean;
                addEventListener: (t: string, fn: (e: unknown) => void) => void;
                setTimeout: (f: () => void) => number; clearTimeout: () => void; setInterval: () => number; clearInterval: () => void;
                window?: unknown;
                application?: MbAppObj;
                lmMbPlayers?: MbRegObj;
                spects?: unknown[];
                legendmod?: { playerMass: number; [k: string]: unknown };
            } = {
                console: { log: noop, warn: noop }, Date, Math, Object, Array, Number, String, isFinite, toastr: {},
                document: mDoc, innerWidth: 1280, innerHeight: 720, LM_IS_MOBILE: true, lmIsEmulatedMouse: () => false,
                addEventListener: (t, fn) => { mWinL.push({ type: t, fn }); },
                setTimeout: (f) => { f(); return 1; }, clearTimeout: noop, setInterval: () => 1, clearInterval: noop
            };
            mCtx.window = mCtx;
            vm.createContext(mCtx);
            vm.runInContext(v4.slice(a, b) + '\n' + g1e + '\nfunction lmT(k) { return k; }\n' +
                v4.slice(v4.indexOf('var LM_MB_RING_DEFAULT_COLORS'), v4.indexOf('var LM_MB_RING_SIZE', v4.indexOf('var LM_MB_RING_DEFAULT_COLORS'))) + '\n' +
                block(v4, 'function lmMultiboxControlledPlayer(') + '\n' +
                'var defaultmapsettings = window.defaultmapsettings = { multiboxAmount: 4 };\n' +
                'var legendmod = window.legendmod = { play: true, _connectSeq: 1, playerMass: 1000, multiBoxPlayerExists: true };\n' +
                'var application = window.application = {' + ms.join(',\n') + ',\n' +
                ' mbSelectPlayer(s) { mCalls.push("sel" + s); }, mbAddPlayer() { mCalls.push("add"); }, mbRemovePlayer(s) { mCalls.push("rm" + s); }, mbDisable() { mCalls.push("off"); } };',
                Object.assign(mCtx, { mCalls }));
            const mApp = mCtx.application!, mReg = mCtx.lmMbPlayers!;
            mApp._lmMbMobileRoster = true; (mApp as { _lmMbRosterEl?: unknown })._lmMbRosterEl = mBox; mApp._lmMbRosterBind();
            const mkUnit = (slot: number, mass: number) => {
                const r = mReg.reserve();
                const u = { number: slot + 10, player: true, slotId: r.slotId, slotEpoch: r.slotEpoch, active: true, playerMass: mass, socket: {}, connectionGeneration: 1, connectionOpened: true, _lmSpawnedOnce: true } as unknown as MbUnitObj;
                mReg.attach(u); mCtx.spects!.push(u); return u;
            };
            mkUnit(2, 200); mkUnit(3, 300); const mp4 = mkUnit(4, 400);
            const makeNodes = () => {
                mWrap.children.length = 0;
                const chip2 = mkNode('SPAN', { 'data-lm-mb-slot': '2' }); chip2.className = 'lm-mb-chip';
                const off2 = mkNode('SPAN', { 'data-lm-mb-off': '1' }); off2.className = 'lm-mb-x';
                const chip4 = mkNode('SPAN', { 'data-lm-mb-slot': '4' }); chip4.className = 'lm-mb-chip';
                const rm4 = mkNode('SPAN', { 'data-lm-mb-rm': '4' }); rm4.className = 'lm-mb-x';
                const addN = mkNode('SPAN', { 'data-lm-mb-add': '1' }); addN.className = 'lm-mb-chip lm-mb-add';
                chip2.appendChild(off2); chip4.appendChild(rm4);
                mWrap.appendChild(chip2); mWrap.appendChild(chip4); mWrap.appendChild(addN);
                return { chip2, off2, chip4, rm4, addN };
            };
            const nodes = makeNodes();
            const paintM = (): void => mApp._lmMbRosterPaint(mApp._lmMbRosterHtml());
            paintM();
            const onMDoc = <T extends { type: string }>(e: T): T => { mDocL.filter((l) => l.type === e.type).forEach((l) => l.fn(e)); return e; };
            const touchEv = (type: string, target: MobNode, t: { identifier: number; clientX: number; clientY: number }) => ({
                type, target, changedTouches: [t], cancelable: true, prevented: false, stopped: false,
                preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }
            });
            const pt = (id: number, x: number, y: number) => ({ identifier: id, clientX: x, clientY: y });
            /* 1. P4 remove holds DOM through 250ms mass refresh, commits once, suppresses compat click */
            const w0 = wrState.innerWrites, hBefore = mApp._lmMbRosterLast;
            hitTarget = nodes.rm4;
            onMDoc(touchEv('touchstart', nodes.rm4, pt(41, 50, 20)));
            mp4.playerMass! += 123; paintM();
            const frozePaint = mApp._lmMbRosterLast === hBefore && wrState.innerWrites === w0 && !!mApp._lmMbRosterTap;
            onMDoc(touchEv('touchend', nodes.rm4, pt(41, 51, 21)));
            mCtx.lmIsEmulatedMouse = () => true;
            onMDoc({ type: 'click', target: nodes.rm4, detail: 1, cancelable: true, preventDefault() { }, stopPropagation() { } });
            mCtx.lmIsEmulatedMouse = () => false;
            check('MB-M18 mobile roster: freeze holds DOM through mass refresh, commits rm4 once, suppresses compatibility click',
                frozePaint && mCalls.join() === 'rm4', frozePaint + ' ' + mCalls.join());
            /* 2. Slot epoch replaced mid-touch rejects remove */
            mCalls.length = 0; paintM();
            onMDoc(touchEv('touchstart', nodes.rm4, pt(42, 50, 20)));
            mp4.slotEpoch++;
            onMDoc(touchEv('touchend', nodes.rm4, pt(42, 50, 20)));
            check('    ... slotEpoch change mid-touch cancels stale remove', mCalls.length === 0 && !mApp._lmMbRosterTap, mCalls.join());
            mp4.slotEpoch = 1;
            /* 3. Other finger lifting leaves roster touch alive; releasing over chip4 instead of rm4 or moving >10px aborts */
            onMDoc(touchEv('touchstart', nodes.rm4, pt(43, 50, 20)));
            onMDoc(touchEv('touchend', nodes.rm4, pt(99, 10, 10)));
            const aliveAfterOther = !!mApp._lmMbRosterTap;
            hitTarget = nodes.chip4;
            onMDoc(touchEv('touchend', nodes.rm4, pt(43, 50, 20)));
            const abortedActionSwap = mCalls.length === 0 && !mApp._lmMbRosterTap;
            hitTarget = nodes.rm4;
            onMDoc(touchEv('touchstart', nodes.rm4, pt(44, 50, 20)));
            onMDoc(touchEv('touchmove', nodes.rm4, pt(44, 70, 20)));
            onMDoc(touchEv('touchend', nodes.rm4, pt(44, 50, 20)));
            check('    ... unrelated finger ignored; nested action switch (rm4->chip4) and >10px move cancel without committing',
                aliveAfterOther && abortedActionSwap && mCalls.length === 0);
            /* 4. Add invalidates when capacity drops; sole secondary off commits at count===2 and rejects when count grows to 3 */
            onMDoc(touchEv('touchstart', nodes.addN, pt(45, 80, 20)));
            (mCtx as unknown as { defaultmapsettings: { multiboxAmount: number } }).defaultmapsettings.multiboxAmount = 1;
            hitTarget = nodes.addN;
            onMDoc(touchEv('touchend', nodes.addN, pt(45, 80, 20)));
            const addAborted = mCalls.length === 0;
            (mCtx as unknown as { defaultmapsettings: { multiboxAmount: number } }).defaultmapsettings.multiboxAmount = 4;
            [...mReg.ordered].filter((u2) => u2.slotId >= 3).forEach((u2) => { mReg.release(u2.slotId, u2.slotEpoch); mCtx.spects!.splice(mCtx.spects!.indexOf(u2), 1); });
            paintM();
            hitTarget = nodes.off2;
            onMDoc(touchEv('touchstart', nodes.off2, pt(46, 30, 20)));
            mkUnit(3, 300);
            onMDoc(touchEv('touchend', nodes.off2, pt(46, 30, 20)));
            const offAbortedOnAdd = mCalls.length === 0;
            [...mReg.ordered].filter((u2) => u2.slotId >= 3).forEach((u2) => { mReg.release(u2.slotId, u2.slotEpoch); mCtx.spects!.splice(mCtx.spects!.indexOf(u2), 1); });
            onMDoc(touchEv('touchstart', nodes.off2, pt(47, 30, 20)));
            onMDoc(touchEv('touchend', nodes.off2, pt(47, 30, 20)));
            check('    ... add aborted on lowered capacity; off rejected when 3rd player arrives, commits when sole secondary',
                addAborted && offAbortedOnAdd && mCalls.join() === 'off', mCalls.join());
            /* 5. Hide clears pending tap and leaves paint unfrozen on reshow; desktop click still commits when LM_IS_MOBILE=false */
            mCalls.length = 0; paintM();
            onMDoc(touchEv('touchstart', nodes.chip2, pt(48, 20, 20)));
            mApp._lmMbRosterPaint('');
            const clearedOnHide = !mApp._lmMbRosterTap && mBox.style.display === 'none';
            mApp._lmMbMobileRoster = true;
            mCtx.legendmod!.playerMass = 2222;
            paintM();
            const refreshedOnShow = mBox.style.display === 'block' && /2222/.test(mWrap.innerHTML || '');
            onMDoc(touchEv('touchend', nodes.chip2, pt(48, 20, 20)));
            mCtx.LM_IS_MOBILE = false;
            onMDoc({ type: 'click', target: nodes.chip2, detail: 1, cancelable: true, preventDefault() { }, stopPropagation() { } });
            check('    ... hide cancels tap and allows reshow repaint; desktop click still selects when LM_IS_MOBILE=false',
                clearedOnHide && refreshedOnShow && mCalls.join() === 'sel2', mCalls.join());
        }
    }
}
/* 5d. multibox off from the hotkey command (hk-multiboxOff, no default key) on the real scene: the
 * units close, the Full Map tiles stay as they are, the focus is back on P1, no menu while P1
 * plays (the menu when P1 is not in a game, as after the last death) */
{
    const hkSrc = read(_lmResolvePath('ogario/' + ('hotkeysCommand.js')));
    const hk = block(hkSrc, "'hk-multiboxOff': {");
    if (!hk) check('hk-multiboxOff found', false);
    else {
        for (const p1Alive of [true, false]) {
            const s = MB.scene({ players: 4, fullMap: true, app: true, v4: process.argv[2], sp: process.argv[3] });
            MB.populate(s);
            s.step(1);
            const c = s.ctx as unknown as MbSceneCtx, app = c.application;
            const cmd = (vm.runInContext('({' + hk + '})', s.ctx) as Record<string, { defaultKey: string; keyUp: unknown; keyDown(): void }>)['hk-multiboxOff'];
            const tiles = c.spects.filter((x) => x && !x.player);
            c.lmSetMbUnit(s.player(3)!.src);
            if (!p1Alive) c.legendmod.play = false;
            const menu = app.menuShown;
            cmd.keyDown();
            const after = c.spects;
            check('hotkey Multibox off (P1 ' + (p1Alive ? 'playing' : 'not in a game') + '): the units close, the tiles stay (the same, open), focus on P1, ' + (p1Alive ? 'no menu' : 'the menu'),
                cmd.defaultKey === '' && cmd.keyUp === null && after.filter((x) => x && x.player).length === 0 && tiles.length === 4 &&
                tiles.every((t) => after.includes(t) && !t!.closed) && after.length === 4 && s.focus() === 0 && c.lmMbPlayers.count() === 1 &&
                s.LM.multiBoxPlayerExists === false && app.menuShown === menu + (p1Alive ? 0 : 1), 'focus ' + s.focus() + ', menu ' + (app.menuShown - menu) + ', spects ' + after.length);
            cmd.keyDown();
            check('    ... again: nothing more closes, no second menu', c.spects.length === 4 && app.menuShown === menu + (p1Alive ? 0 : 1));
        }
    }
}
/* 5e. same nick, different skins: P1, P2 and P3 play profiles with one nick and three skins. The
 * switch keys and the roster's select (both ways, twice) write nothing under the nick (no
 * cacheCustomSkin, no customSkinsMap entry, no core.registerSkin: the main player's skin stays its
 * own), each unit's skin is only loaded by its link, and the real lookup (application.customSkinKey)
 * gives each player's cells its own skin: the units' cells carry their profile's URL (spect.js
 * cell.skin), the main player's cells get the nick's skin */
{
    const ms = ['        customSkinKey(nick, color, skinKey, nameOnly, own) {', '        _lmSkinAt(key, custom, vanilla) {', '        _lmSkinKeys(nick, color, hexColor) {',
        '        _lmSkinCacheKey(skinUrl) {'].map((m) => block(v4, m));
    const clan = /\nvar _RE_CLAN_TAG = [^\n]*/.exec(v4);
    if (ms.some((m) => !m) || !clan) check('skin lookup code found', false);
    else {
        const url = (i: number | string): string => 'https://skins.test/same' + i + '.png';
        const s = MB.scene({ players: 3, app: true, v4: process.argv[2], sp: process.argv[3] });
        MB.populate(s);
        s.step(1);
        const c = s.ctx as unknown as MbSceneCtx, app = c.application;
        vm.runInContext('profiles = [0, 1, 2, 3, 4, 5].map(function (i) { return { nick: "Same", color: "#00000" + i, skinURL: "' + url('') + '".replace(".png", i + ".png") }; });' +
            'ogarcopythelb = { nick: "Same", skinURL: profiles[0].skinURL };', s.ctx);
        const cntSt = { writes: 0, registered: 0 };
        const map: Record<string, string> = { Same: url(0) };
        app.customSkinsMap = new Proxy(map, { set(t, k2, v) { cntSt.writes++; t[String(k2)] = String(v); return true; } });
        c.core = { registerSkin() { cntSt.registered++; }, split() { } };
        app.ensureMbSlots();
        c.lmSetMbUnit(0);
        app.preloaded.length = 0;
        for (let r = 0; r < 2; r++) {
            for (let i = 0; i < 3; i++) app.multiboxchange();
            for (let i = 0; i < 3; i++) app.multiboxback();
            [2, 3, 1, 3, 2, 1].forEach((sl) => app.mbSelectPlayer(sl));
        }
        const units = [s.player(2)!.unit as unknown as MbUnitObj, s.player(3)!.unit as unknown as MbUnitObj];
        const skinOf = (u: MbUnitObj): string => c.profiles[c.lmMbProfileIdx(u)].skinURL;
        check('same nick: switching writes nothing under the nick (main skin kept, no register, no nick cache)', cntSt.writes === 0 && cntSt.registered === 0 && !app.skins.length && map.Same === url(0),
            'writes ' + cntSt.writes + ', registered ' + cntSt.registered + ', nick cache ' + app.skins.join());
        check('    ... each unit plays its own skin (P2 ' + url(1).slice(-9) + ', P3 ' + url(2).slice(-9) + '), loaded by its link only', skinOf(units[0]) === url(1) && skinOf(units[1]) === url(2) &&
            app.preloaded.length > 0 && app.preloaded.every((u) => u === url(1) || u === url(2)), app.preloaded.join());
        /* the real lookup over the cells as the renderers ask it */
        const lk: { console: { log(): void }; app?: { customSkinKey(n: string, col: string, sk: string, no: boolean, own: boolean): string } } = { console: { log: noop } };
        vm.createContext(lk);
        vm.runInContext(clan[0] + '\nvar defaultmapsettings = { customSkins: true, vanillaSkins: false };\nvar LM = { gameMode: ":ffa" };\n' +
            'var app = ({' + ms.join(',\n') + ',\n customSkinsCache: {}, loaded: [], customSkinsMap: ' + JSON.stringify(map) + ',\n' +
            ' teamSkinUrl() { return null; }, checkSkinURL(u) { return u; }, loadSkin(c, u) { this.loaded.push(u); } });', lk);
        const key = (cell: { targetNick: string; color: string; skin: string }): string => lk.app!.customSkinKey(cell.targetNick, cell.color, cell.skin, false, true);
        const mainCell = { targetNick: 'Same', color: '#000000', skin: '' };
        const unitCells = units.map((u) => ({ targetNick: 'Same', color: '#000000', skin: skinOf(u) }));
        const got = [mainCell].concat(unitCells).map(key);
        check('    ... the lookup: P1 its nick\'s skin, P2 and P3 the skins their cells carry (one nick, three skins)', got.join() === [url(0), url(1), url(2)].join(), got.join());
    }
}
/* 5f. Handoff 2026-11-28, sections 2 to 4, on the scene with the real code (Full Map off and on):
 * - the manual choice follows the spawn focus (lmMbCanSteer): a unit whose orientation is not
 *   verified, or a dead one spawning again, is a choice that waits (lmMbPendingUnit); the player in
 *   control keeps the mouse, keys and camera until the unit can take them, once (one multiboxSwap);
 *   no time makes a provisional orientation a verified one; a newer choice ends the earlier one; a
 *   socket closing, a removal or a new unit in the slot end it (13.1);
 * - spect.js onclose: a unit in focus that loses its socket, dead or alive, hands the focus on
 *   (lmMbFallbackUnit 'disconnect'), with both "Auto-switch focus after death" settings and after
 *   the last retry; a late close of an old socket changes nothing; a background reconnect does not
 *   take the focus from a newer choice (13.2), including the exact reproduction of the handoff;
 * - multiboxPlayerEnabled, lmMbPlayers.activeSlot, lmMbFocused, lmActiveUnit and
 *   lmMultiboxControlledPlayer agree after every transition, also with a multiboxSwap listener that
 *   removes or switches players while it runs (13.3; the actions themselves: splitmacros.js). */
{
    const onclose = block(sp, '    onclose(socket, generation) {');
    const extra = ['function lmActiveUnit(', 'function lmMultiboxControlledPlayer('].map((m) => block(v4, m));
    if (!onclose || extra.some((x) => !x)) check('spect.js onclose / lmActiveUnit found', false);
    else {
        const mk = (o?: { players?: number; fullMap?: boolean; ids?: number[] }) => {
            const o2 = o || {};
            const s = MB.scene({ players: o2.players || 4, fullMap: !!o2.fullMap, ids: o2.ids, v4: process.argv[2], sp: process.argv[3], app: true });
            MB.populate(s);
            const c = s.ctx as unknown as MbSceneCtx, app = c.application;
            vm.runInContext(extra.join('\n') + '\nUnit.prototype.onclose = (class { ' + onclose + ' }).prototype.onclose;\n' +
                'Unit.prototype.flushCellsData = function () { }; Unit.prototype._lmDropLooks = function () { };\n' +
                'Unit.prototype.resetConnectionState = function () { this.openSecond = false; this.connectionOpened = false; };', s.ctx);
            s.step(2);
            app.mbSelectPlayer(1); /* every first spawn took the focus in turn: P1 controlled */
            const got: string[] = [];
            c.LMEvents.on('multiboxSwap', (d) => { got.push(d.unit + '<' + d.previous); });
            const u = (slot: number): MbUnitObj => s.player(slot)!.unit as unknown as MbUnitObj;
            /* the unit's orientation: verified while _lmPlaced */
            const unverify = (slot: number): MbUnitObj => { const x = u(slot); x._lmPlaced = false; x.transformReady = function () { return !!this._lmPlaced; }; return x; };
            /* every reader names the same player */
            const agree = (): boolean => {
                const n = +(c.multiboxPlayerEnabled || 0), f = c.lmMbFocused(), a2 = c.lmActiveUnit(true), slot = c.lmMbPlayers.activeSlot;
                return (n ? !!f && +f.number === n && f.player === true : (f as unknown) === s.LM) && a2.target === f && slot === c.lmMultiboxControlledPlayer() &&
                    slot === c.lmMbSlotOf(f) && (+(c.multiboxPlayerEnabled || 0)) === n;
            };
            return { s, c, app, got, u, unverify, agree, f: () => s.focus() };
        };
        for (const fullMap of [false, true]) {
            const tag = fullMap ? ' (Full Map on)' : ' (Full Map off)';
            /* 13.1 the handoff's case: P1 usable, P2 not verified */
            {
                const t = mk({ fullMap }), p2 = t.unverify(2);
                check('5f. P1 controlled, P2 alive but its orientation not verified: chosen, the choice waits, P1 keeps the control (no swap)' + tag,
                    t.app.mbSelectPlayer(2) === true && t.f() === 0 && t.got.length === 0 && pendOf(t.c) === p2 && p2._lmFocusWait === 1 && t.agree(), t.f());
                const nowFn = Date.now;
                t.c.Date = { now: () => nowFn() + 60000 };
                t.s.step(5);
                t.c.Date = Date;
                check('    ... a minute later, still not verified: P1 still controlled (no timeout makes it verified)' + tag, t.f() === 0 && t.got.length === 0 && t.agree(), t.f());
                p2._lmPlaced = true; t.s.step(3);
                check('    ... verified: P2 takes the control once (one swap; camera, cursor, actions, slot agree)' + tag,
                    t.f() === p2.number && t.got.join() === p2.number + '<0' && t.c.lmMbPlayers.activeSlot === 2 && !pendOf(t.c) && t.agree(), t.got.join());
                /* a newer choice ends the earlier one */
                t.app.mbSelectPlayer(1); p2._lmPlaced = false;
                const p3 = t.unverify(3);
                t.app.mbSelectPlayer(2); t.app.mbSelectPlayer(3);
                p2._lmPlaced = true; t.s.step(2);
                check('    ... P2 then P3 chosen (both not verified): P2 verified first does not take the control, P3 waits' + tag,
                    t.f() === 0 && !p2._lmFocusWait && pendOf(t.c) === p3 && t.agree(), t.f());
                t.got.length = 0;
                p3._lmPlaced = true; t.s.step(2);
                check('    ... P3 verified: it takes the control, once' + tag, t.f() === p3.number && t.got.join() === p3.number + '<0' && t.agree(), t.got.join());
                /* the switch keys go on from the choice that waits: P4 chosen (waiting), back: P3 */
                const p4 = t.unverify(4);
                t.app.mbSelectPlayer(4);
                const w = pendOf(t.c) === p4 && t.f() === p3.number;
                t.app.multiboxback();
                check('    ... P4 chosen (waiting), the back key: from P4 to P3 (the choice ends, P3 kept)' + tag, w && t.f() === p3.number && !pendOf(t.c) && !p4._lmFocusWait, t.f());
            }
            /* 13.1 stale claims: removal and a new unit in the slot, a socket that closes */
            {
                const t = mk({ fullMap }), p4 = t.unverify(4), n4 = p4.number;
                t.app.mbSelectPlayer(4);
                t.app.mbRemovePlayer(4);
                const added = t.app.mbAddPlayer();
                p4._lmPlaced = true; p4._lmFocusWait = 1; p4.openSecond = true; p4.active = true; p4._lmOwn = [{ x: 1, y: 1, size: 60, targetSize: 60, spectator: n4 }];
                p4.beforecalculation(); /* a late call of the removed unit */
                check('5f. P4 chosen (waiting), removed, a new unit in slot 4: the old unit\'s late spawn takes nothing, P1 controlled' + tag,
                    !!added && added.slotId === 4 && t.f() === 0 && t.got.length === 0 && !pendOf(t.c) && t.agree(),
                    t.f() + ' new ' + (added && added.number) + ' old ' + n4);
                t.c.lmSetMbUnit(n4, p4);
                check('    ... lmSetMbUnit with the old object (its number reused or not): refused, the focus stays' + tag, t.f() === 0 && t.agree(), t.f());
                const p3 = t.unverify(3);
                t.app.mbSelectPlayer(3);
                const sock = p3.socket = {};
                p3.onclose(sock, p3.connectionGeneration);
                check('    ... P3 chosen (waiting), its socket closes: the choice ends with it' + tag, t.f() === 0 && !pendOf(t.c) && !p3._lmFocusWait && !p3._lmFocusOnSpawn && t.agree(), t.f());
                t.s.reconnect(3); p3._lmPlaced = true; t.s.step(3);
                check('    ... its reconnect and background spawn, verified: P1 keeps the control' + tag, t.f() === 0 && t.got.length === 0 && t.agree(), t.f());
            }
            /* dead players: chosen while another plays (it spawns again, then takes the control), with
             * "Auto-switch focus after death" on and off; nothing of ours alive: controlled at once */
            for (const off of [false, true]) {
                const t = mk({ fullMap }), p2 = t.u(2), sw = off ? ' (auto-switch off)' : ' (auto-switch on)';
                if (off) t.c.defaultmapsettings.mbSwitchAfterDeath = false;
                t.s.kill(2);
                const req = p2.spawnRequests!;
                t.app.mbSelectPlayer(2);
                check('5f. P1 plays, the dead P2 chosen' + sw + ': it spawns again, P1 keeps the control meanwhile' + tag,
                    t.f() === 0 && p2.spawnRequests === req + 1 && pendOf(t.c) === p2 && t.agree(), t.f());
                t.s.respawn(2, undefined, { background: true }); t.s.step(2);
                check('    ... its spawn: P2 controlled, once' + sw + tag, t.f() === p2.number && t.got.join() === p2.number + '<0' && t.agree(), t.got.join());
                for (let k2 = 1; k2 <= 4; k2++) t.s.kill(k2);
                t.app.mbSelectPlayer(3);
                check('    ... nothing of ours alive: the dead P3 chosen is controlled at once and spawns again' + sw + tag,
                    t.f() === t.u(3).number && t.u(3)._lmFocusOnSpawn === true && t.agree(), t.f());
            }
            /* the death fallback passes a unit not verified: P2 dies (P1 dead), P3 not verified, P4 plays */
            {
                const t = mk({ fullMap }), p3 = t.unverify(3);
                t.s.kill(1);
                t.app.mbSelectPlayer(2);
                t.s.kill(2);
                check('5f. P1 dead, the controlled P2 dies, P3 not verified, P4 plays: the focus to P4' + tag, t.f() === t.u(4).number && t.agree(), t.f());
                t.s.kill(4);
                check('    ... P4 dies too: no unit to steer, the focus on the dead P1, P3 takes it once verified' + tag, t.f() === 0 && p3._lmFocusWait === 2 && t.agree(), t.f());
                p3._lmPlaced = true; t.s.step(2);
                check('    ... P3 verified: P3 controlled' + tag, t.f() === p3.number && t.agree(), t.f());
            }
            /* 13.2 the exact reproduction (handoff section 3): selected source 17, P1 dead, 17 inactive,
             * socket generation 2 matching the current socket, closedByUser false, 8 reconnects made;
             * another surviving unit (16) */
            for (const off of [false, true]) {
                const t = mk({ fullMap, players: 4, ids: [16, 17, 5] }), u17 = t.u(3), sw = off ? ' (auto-switch off)' : ' (auto-switch on)';
                if (off) t.c.defaultmapsettings.mbSwitchAfterDeath = false;
                t.s.kill(4); t.s.kill(1); t.s.kill(3);
                t.c.lmSetMbUnit(17);
                const sock = {};
                Object.assign(u17, { socket: sock, connectionGeneration: 2, closedByUser: false, _reconnectAttempts: 8, reconnectTimer: null, _openedAt: 0 });
                t.got.length = 0;
                u17.onclose(sock, 2);
                check('5f. reproduction: the selected dead 17 loses its socket on its last retry, P1 dead, 16 alive: the focus to 16' + sw + tag,
                    t.f() === 16 && u17.socket === null && u17._reconnectAttempts === 9 && !u17.reconnectTimer && t.got.join() === '16<17' && t.agree(),
                    t.f() + ' attempts ' + u17._reconnectAttempts);
                t.got.length = 0;
                u17.onclose(sock, 1);
                const old = {}; u17.socket = {}; u17.connectionGeneration = 3;
                u17.onclose(old, 3);
                check('    ... a late close of an old socket or generation: nothing changes' + sw + tag, t.f() === 16 && t.got.length === 0 && u17.socket !== null, t.f());
                /* a newer choice (P1: Play, the scene spawns it at once), then the background reconnect +
                 * spawn of 17 */
                t.app.mbSelectPlayer(1);
                t.s.reconnect(3); t.s.step(2);
                check('    ... P1 chosen (Play), then 17 reconnects and spawns in the background: P1 keeps the control' + sw + tag, t.f() === 0 && t.got.join() === '0<16' && t.agree(), t.got.join());
                t.s.LM.play = false; t.s.kill(2); t.s.kill(3);
                t.app.mbSelectPlayer(2); /* the dead 16 chosen (nothing alive): controlled at once, spawning */
                t.s.respawn(3, undefined, { background: true }); t.s.step(2);
                check('    ... the dead 16 chosen and spawning, 17 spawns in the background meanwhile: 16 keeps the focus' + sw + tag, t.f() === 16 && t.agree(), t.f());
            }
            {
                const t = mk({ fullMap, players: 3 }), p2 = t.u(2), p3 = t.u(3);
                t.c.defaultmapsettings.mbSwitchAfterDeath = false;
                t.app.mbSelectPlayer(3); t.s.kill(3);
                const kept = t.f() === p3.number;
                const sock = p3.socket = {};
                p3.onclose(sock, p3.connectionGeneration);
                check('5f. P1 alive, the selected P3 dies (auto-switch off: it keeps the focus), then loses its socket: P1 controlled' + tag, kept && t.f() === 0 && t.agree(), t.f());
                for (let k2 = 1; k2 <= 3; k2++) t.s.kill(k2);
                t.s.respawn(2, undefined, { background: true }); t.s.step(1);
                t.app.mbSelectPlayer(2);
                const menus = t.app.menuShown, s2 = p2.socket = {};
                p2.onclose(s2, p2.connectionGeneration);
                check('    ... the last living player (P2, controlled) loses its socket: the menu once, its latch, the focus on the dead P1' + tag,
                    t.app.menuShown === menus + 1 && !!t.c._lmMbDeathMenuAt && t.f() === 0 && t.agree(), (t.app.menuShown - menus) + ' focus ' + t.f());
                p2.socket = {}; p2.onclose(p2.socket, p2.connectionGeneration);
                check('    ... its reconnects fail: no second menu, the focus stays' + tag, t.app.menuShown === menus + 1 && t.f() === 0, t.app.menuShown - menus);
            }
            /* audit 2026-11-28 MB-06: Play (LM.sendNick: the main player spawns) is a choice of P1 too:
             * a unit chosen before that still waits (a dead one spawning again, one not verified)
             * takes no focus afterwards (lmMbChoicesEnd) */
            {
                const nA = v4.indexOf('        sendNick(nick) {'), nB = v4.indexOf('            // ===== Garix join', nA);
                const playFn = (t: ReturnType<typeof mk>) => vm.runInContext('legendmod.sendNick = (function (ogario) { return ({' + v4.slice(nA, nB) + '}}).sendNick; })(legendmod);', t.c as unknown as vm.Context);
                const t = mk({ fullMap }), p2 = t.u(2), p3 = t.u(3);
                playFn(t);
                t.app.mbSelectPlayer(3); t.s.kill(1); t.s.kill(2);
                t.app.mbSelectPlayer(2);
                const waits = pendOf(t.c) === p2 && p2._lmFocusOnSpawn === true && t.f() === p3.number;
                t.c.legendmod.sendNick('');
                t.s.respawn(1);
                t.s.respawn(2, undefined, { background: true }); t.s.step(2);
                check('5f. MB-06: P3 controlled, P1 dead, the dead P2 chosen (it spawns again, the choice waits), then Play: P1 controlled, P2\'s spawn takes nothing' + tag,
                    nA > 0 && nB > nA && waits && t.f() === 0 && !pendOf(t.c) && !p2._lmFocusOnSpawn && t.agree(), [waits, t.f()].join());
                const q = mk({ fullMap }), p4 = q.unverify(4);
                playFn(q);
                q.s.kill(1);
                q.app.mbSelectPlayer(4);
                const w4 = pendOf(q.c) === p4 && p4._lmFocusWait === 1;
                q.c.legendmod.sendNick('');
                q.s.respawn(1);
                p4._lmPlaced = true; q.s.step(2);
                check('    ... P4 chosen while not verified (the choice waits), then Play: P4 verified afterwards stays in the background' + tag,
                    w4 && q.f() === 0 && !pendOf(q.c) && !p4._lmFocusWait && q.agree(), [w4, q.f()].join());
            }
            /* MB-13: respawn() of a living unit asks for nothing and leaves no choice waiting (the
             * roster marked it pending and other spawns were held back until its death) */
            {
                const t = mk({ fullMap }), p2 = t.u(2), p3 = t.u(3), req = p2.spawnRequests;
                p2.respawn();
                const pendU = pendOf(t.c) as MbUnitObj | null;
                check('5f. MB-13: respawn() of the living P2 (P1 controlled): no request, no focus mark, no choice waiting' + tag,
                    p2.spawnRequests === req && !p2._lmFocusOnSpawn && !p2._lmWantFocusAt && !pendU && t.c.lmMbAutoFocusOk(p3) === true && t.f() === 0 && t.agree(),
                    [p2.spawnRequests! - req!, p2._lmFocusOnSpawn, pendU && pendU.number].join());
            }
            /* MB-14: a unit that gave up reconnecting (8 attempts) keeps its slot as offline; chosen, it
             * connects again with the full retry budget; removed, its slot is free at once */
            {
                const t = mk({ fullMap }), p3 = t.u(3);
                t.s.kill(3);
                const sock = {};
                Object.assign(p3, { socket: sock, connectionGeneration: 2, closedByUser: false, _reconnectAttempts: 8, reconnectTimer: null, _openedAt: 0 });
                p3.onclose(sock, 2);
                p3.open = false; /* no socket */
                const off = t.c.lmMbStatus(p3) === 'offline' && t.c.lmMbPlayers.get(3) === p3 && !p3.reconnectTimer && p3._reconnectAttempts === 9;
                const c0 = p3.connects!;
                t.app.mbSelectPlayer(3);
                check('5f. MB-14: P3 gave up reconnecting: offline in its slot; chosen, it connects again (retries reset), the choice waits, P1 controlled' + tag,
                    off && p3.connects === c0 + 1 && p3._reconnectAttempts === 0 && pendOf(t.c) === p3 && t.f() === 0 && t.agree(), [off, p3.connects! - c0, t.f()].join());
                const n = t.c.lmMbPlayers.count();
                t.app.mbRemovePlayer(3);
                const n2 = t.c.lmMbPlayers.count(), added = t.app.mbAddPlayer();
                check('    ... removed: its slot is free at once (Add Player opens slot 3 again)' + tag, n2 === n - 1 && !!added && added.slotId === 3 && added !== p3 && !pendOf(t.c), [n, n2, added && added.slotId].join());
            }
            /* MB-15: the death menu's latch is taken only by the spawn that resumes the control */
            {
                const t = mk({ fullMap, players: 3 }), p2 = t.u(2);
                t.c.defaultmapsettings.mbSwitchAfterDeath = false;
                t.app.mbSelectPlayer(2);
                const shown = t.app.menuShown;
                t.s.kill(1); t.s.kill(3); t.s.kill(2);
                const hidden = t.app.menuHidden, last = t.app.menuShown === shown + 1 && !!t.c._lmMbDeathMenuAt && t.f() === p2.number;
                t.s.respawn(3, undefined, { background: true }); t.s.step(1);
                const bg = t.f() === p2.number && t.app.menuHidden === hidden && !!t.c._lmMbDeathMenuAt;
                t.s.respawn(2); t.s.step(1);
                check('5f. MB-15: auto-switch off, the last death (P2 in focus): P3 spawning in the background keeps the menu and its latch; P2 spawning again takes the control and hides it' + tag,
                    last && bg && t.f() === p2.number && t.app.menuHidden === hidden + 1 && !t.c._lmMbDeathMenuAt && t.agree(), [last, bg, t.app.menuHidden - hidden].join());
            }
            {
                const t = mk({ fullMap, players: 3 }), p2 = t.u(2);
                t.s.kill(1); t.s.kill(2); t.s.kill(3);
                const latch = !!t.c._lmMbDeathMenuAt && t.f() === 0;
                t.app.mbSelectPlayer(2); /* nothing alive: P2 controlled at once, spawning again */
                const hidden = t.app.menuHidden;
                t.s.respawn(3, undefined, { background: true }); t.s.step(1);
                const bg = t.f() === p2.number && t.app.menuHidden === hidden && !!t.c._lmMbDeathMenuAt;
                t.s.respawn(2, undefined, { background: true }); t.s.step(1);
                check('    ... auto-switch on, nothing alive, the dead P2 chosen; P3 spawns first in the background: menu and latch kept; P2\'s spawn hides it' + tag,
                    latch && bg && t.f() === p2.number && t.app.menuHidden === hidden + 1 && !t.c._lmMbDeathMenuAt && t.agree(), [latch, bg, t.app.menuHidden - hidden].join());
            }
            {
                const t = mk({ fullMap }), p4 = t.unverify(4), n4 = p4.number;
                t.app.mbSelectPlayer(4);
                t.app.mbRemovePlayer(4);
                t.s.LM.play = false; t.c._lmMbDeathMenuAt = Date.now();
                const hidden = t.app.menuHidden;
                p4._lmPlaced = true; p4._lmFocusWait = 1; p4.openSecond = true; p4.active = true; p4._lmOwn = [{ x: 1, y: 1, size: 60, targetSize: 60, spectator: n4 }];
                p4.beforecalculation(); /* a late call of the removed unit, refused by lmSetMbUnit */
                check('    ... a late spawn of a removed unit (refused, the focus not on it): the latch stays, nothing hidden' + tag, !!t.c._lmMbDeathMenuAt && t.app.menuHidden === hidden && (t.c.lmMbFocused() as unknown) !== p4 && t.agree(), t.app.menuHidden - hidden);
            }
            /* STATE-13: lmMbPlayers owns both death flags (setDeathMenuAt, setMainHeld); the Esc path clears the latch through application */
            {
                const t = mk({ fullMap }), reg = t.c.lmMbPlayers;
                reg.setDeathMenuAt(5);
                const at = t.c._lmMbDeathMenuAt === 5;
                reg.setMainHeld(true, 'x');
                const held = t.c.mainPlayerDeadMbActive === true && reg.mainHeldWhy === 'x';
                t.app._lmMbMenuByHand();
                const esc = t.c._lmMbDeathMenuAt === 0;
                reg.setMainHeld(false, 'test');
                check('STATE-13: setDeathMenuAt / setMainHeld write the window flags; application._lmMbMenuByHand clears the latch' + tag,
                    at && held && esc && t.c.mainPlayerDeadMbActive === false && reg.mainHeldWhy === 'test', [at, held, esc].join());
            }
            /* 13.3 a multiboxSwap listener that removes the unit taking the focus, or switches back */
            {
                const t = mk({ fullMap }), p3 = t.u(3);
                let once = true;
                t.c.LMEvents.on('multiboxSwap', (d) => { if (once && d.unit === p3.number) { once = false; t.app.mbRemovePlayer(3); } });
                t.app.mbSelectPlayer(3);
                check('5f. a swap listener removes the unit just chosen: the focus moves on, every reader agrees' + tag, t.f() === 0 && p3._lmRemoved === true && t.agree(), t.f());
                const p2 = t.u(2);
                t.s.kill(1); t.s.kill(2); t.s.kill(4);
                let back = true;
                t.c.LMEvents.on('multiboxSwap', (d) => { if (back && d.unit === p2.number) { back = false; t.app.mbSelectPlayer(1); } });
                t.app.mbSelectPlayer(2);
                t.s.respawn(2, undefined, { background: true }); t.s.step(2);
                check('    ... a listener switches back to P1 while the dead P2 is chosen: P1 kept, P2\'s spawn takes nothing' + tag, t.f() === 0 && !p2._lmFocusOnSpawn && t.agree(), t.f());
                t.c.lmSetMbUnit(p3.number);
                check('    ... lmSetMbUnit with the removed unit\'s number: refused, the focus stays' + tag, t.f() === 0 && t.agree(), t.f());
                const tile = t.s.tiles.length ? t.s.tiles[0].unit : null;
                if (tile) {
                    t.c.lmSetMbUnit(tile.number);
                    check('    ... lmSetMbUnit with a Full Map tile\'s number (a passive spectator): refused, the focus stays' + tag, t.f() === 0 && t.agree(), t.f());
                }
            }
        }
    }
}
/* MB-15: the menu opened by hand (Esc) is the player's: the hotkeys' ESC clears the death menu's latch
 * before it shows the menu, so no unit's spawn hides it */
{
    const i = v4.indexOf("'ESC' === pressedKey"), j = i < 0 ? -1 : v4.indexOf('application.showMenu()', i);
    check('MB-15: Esc (the menu by hand) clears the death menu\'s latch before showMenu', i > 0 && j > i && j - i < 400 && v4.slice(i, j).indexOf('application._lmMbMenuByHand()') > 0);
}
/* 6. a spectator (Full Map tile, in-game spectator) with its active flag set is never a living
 * player (lmMbAlive): terminate and beforecalculation skip it for the focus and the last-death menu */
{
    const term = block(sp, '    terminate(reason) {'), before = block(sp, '    beforecalculation() {');
    const env = () => {
        const ctx: {
            console: { log(): void; warn(): void }; toastr: Record<string, unknown>; Date: DateConstructor; Math: Math; menuShown: number;
            document: { addEventListener(): void };
            window?: unknown;
            Unit?: new(n: number, player: boolean) => { number: number; player: boolean; active: boolean; _lmWantFocusAt?: number; terminate(): void; beforecalculation(): void };
            spects?: unknown[];
            multiboxPlayerEnabled?: number | null;
        } = { console: { log: noop, warn: noop }, toastr: {}, Date, Math, menuShown: 0, document: { addEventListener: noop } };
        ctx.window = ctx;
        vm.createContext(ctx);
        vm.runInContext(sourcePaths.NET_TICK_PER_ENTRY + v4.slice(a, b), ctx);
        vm.runInContext('window.Unit = class Unit { constructor(n, player) { this.number = n; this.player = player; this.active = true; this.cells = []; }\n' +
            'getOwnPlayerCells() { return this.cells; }\ncalculatePlayerMassAndPosition() { }\n' + term + '\n' + before + '\n' + unitSyncFns + '\n}\n' +
            'var application = window.application = { showMenu() { window.menuShown++; }, hideMenu() { } };\n' +
            'var defaultmapsettings = window.defaultmapsettings = {};\n' +
            'var legendmod = window.legendmod = { play: false }, LM = legendmod;', ctx);
        ctx.spects!.length = 0;
        return ctx;
    };
    {
        const ctx = env(), tile = new ctx.Unit!(1, false), u = new ctx.Unit!(2, true), w = new ctx.Unit!(3, true);
        ctx.spects!.push(tile, u, w);
        ctx.multiboxPlayerEnabled = 2;
        u.terminate();
        check('focused unit dies, main dead: the focus skips the spectator listed first and goes to the living unit',
            ctx.multiboxPlayerEnabled === 3 && ctx.menuShown === 0, 'focus ' + ctx.multiboxPlayerEnabled + ' menu ' + ctx.menuShown);
        ctx.multiboxPlayerEnabled = 3; w.active = true; w._lmWantFocusAt = 0;
        u.active = false;
        w.beforecalculation();
        check('focused unit without cells (beforecalculation): never to the spectator', ctx.multiboxPlayerEnabled === null, 'focus ' + ctx.multiboxPlayerEnabled);
    }
    {
        const ctx = env(), tile = new ctx.Unit!(1, false), u = new ctx.Unit!(2, true);
        ctx.spects!.push(tile, u);
        ctx.multiboxPlayerEnabled = 2;
        u.terminate();
        check('the last unit dies, only a spectator left: no focus on it and the death menu shows',
            !ctx.multiboxPlayerEnabled && ctx.menuShown === 1, 'focus ' + ctx.multiboxPlayerEnabled + ' menu ' + ctx.menuShown);
    }
}

/* 8. Decision 8: no death menu over the living multibox unit you control. The menu (#overlays)
 * blocks the mouse buttons, the pad and the phone buttons, so the main player's (P1) death on Garix
 * ("Auto-switch focus after death" off), Senpa and the Imsolo / Agar2 death notification put it over
 * the unit you play (updateCells and Sigmally did not), and so did a failed captcha check. With P1
 * selected, a selected dead unit or no unit the menu shows as before. */
{
    const capt = read(_lmResolvePath('ogario/' + ('captcha.js')));
    const gi = v4.indexOf('application.switchToNextLivingUnit never existed');
    const garix = gi < 0 ? null : block(v4, 'if (this.removePlayerCell && !this.playerCells.length) {', v4.lastIndexOf('// Death check', gi));
    const si = v4.indexOf('// Death check (as the Sigmally parser)');
    const senpa = si < 0 ? null : block(v4, 'if (self.removePlayerCell && !self.playerCells.length) {', si);
    const ii = v4.indexOf('case 21: // 0x15');
    const imsolo = ii < 0 ? null : block(v4, "if (this.serverType === 'imsolo' || this.serverType === 'agar2') {", ii);
    const reopen = block(capt, '    function lmReopenMenu() {');
    if (!garix || !senpa || !imsolo || !reopen || garix.indexOf('switchToNextLivingUnit') < 0) check('death menu code found', false);
    else {
        const paths: Record<string, string> = {
            garix: '(function () {' + garix + '}).call(legendmod);',
            senpa: 'var self = legendmod;\n' + senpa,
            'imsolo death notification': '(function () {' + imsolo + '}).call(legendmod);',
            'captcha failed': reopen + '\nlmReopenMenu();'
        };
        const run = (code: string, o: { autoSwitch?: boolean; captcha?: boolean; unit?: string; focus?: number }): number | string => {
            const ctx: {
                console: { log(): void; warn(): void }; toastr: Record<string, unknown>; Date: DateConstructor; menuShown: number;
                window?: unknown;
                legendmod?: { play: boolean };
                spects?: unknown[];
                multiboxPlayerEnabled?: number | null;
            } = { console: { log: noop, warn: noop }, toastr: {}, Date, menuShown: 0 };
            ctx.window = ctx;
            vm.createContext(ctx);
            vm.runInContext(sourcePaths.NET_TICK_PER_ENTRY + v4.slice(a, b), ctx);
            vm.runInContext('var defaultmapsettings = window.defaultmapsettings = { mbSwitchAfterDeath: ' + !!o.autoSwitch + ' };\n' +
                'var application = window.application = { onPlayerDeath() { }, showMenu() { window.menuShown++; } };\n' +
                'var legendmod = window.legendmod = { play: true, serverType: "imsolo", removePlayerCell: true, playerCells: [], playerCellsMulti: [], multiBoxPlayerExists: true }, LM = legendmod;\n' +
                'window.userBots = { isAlive: true, startedBots: false };', ctx);
            if (o.captcha) ctx.legendmod!.play = false;
            ctx.spects!.length = 0;
            if (o.unit) ctx.spects!.push({ number: 2, slotId: 2, player: true, active: o.unit === 'alive' });
            ctx.multiboxPlayerEnabled = o.focus || null;
            try { vm.runInContext(code, ctx); } catch (e) { return 'error ' + (e instanceof Error ? e.message : String(e)); }
            return ctx.menuShown;
        };
        for (const p of Object.keys(paths)) {
            const o = { captcha: p === 'captcha failed' };
            const live = run(paths[p], Object.assign({ unit: 'alive', focus: 2 }, o));
            check(p + ': P1 dead, the living P2 selected: no death menu over it', live === 0, live);
            const rest = [run(paths[p], Object.assign({ unit: 'dead', focus: 2 }, o)), run(paths[p], Object.assign({ unit: 'alive', focus: 0 }, o)), run(paths[p], o)];
            /* decision 6: a death menu only when nothing of ours lives (lmMbDeathMenuDue), so not with
             * P1 selected while P2 plays on; the captcha's "press Play again" menu is no death menu
             * and still only spares the living unit you control */
            const want = o.captcha ? '1,1,1' : '1,0,1';
            check(p + ': P2 selected but dead, P1 selected (P2 alive), no unit: ' + (o.captcha ? 'the menu as before' : 'the menu, none while P2 lives, the menu'),
                rest.join() === want, rest.join());
        }
    }
}

/* 9. the input state at the end of a life (lib/mbplayers.js scene, P1 + P2 + P3, with the real
 * lmActiveUnit, window.core.act, application._lmLifeInputEnd, feed / permanent feed / held feed,
 * 16 split and crazy double split, on a virtual clock): the life of the player you control (P2)
 * ends by death, lost socket (spect.js terminate 'disconnect'), removal (lmMbRemoveUnit), Multibox
 * off (LM._lmMbStop) or a server change (LM.flushSpecsData) while Pause, permanent feed, a 16 split
 * and a crazy double split's aim lock run: Pause, the permanent feed and the lock end, and nothing
 * more is sent to anyone (none of it reaches the player the focus moves to). A background player's
 * (P3's) death, lost socket or removal leaves the inputs of P2 as they were; the phone's held Feed
 * ends with P2's lost socket and goes on at P3's. */
{
    const opt = { v4: process.argv[2], sp: process.argv[3], app: true };
    const ca = v4.indexOf('\n        act(m, bound) {'), cb = v4.indexOf('\n        specialOn() {', ca);
    const ms = ['_lmLifeInputEnd(', '_lmFocusInputEnd(', 'feed(', '_lmFeedTick(', 'macroFeedPerm(', 'macroFeed(', 'macrobotFeed(', '_lmMacroId(', '_lmMacroSame(', '_lmSplitRun(', 'split(', 'split16(', 'crazyDoubleSplit(']
        .map((m) => block(v4, '\n        ' + m));
    const au = block(v4, 'function lmActiveUnit(') + '\n' + (block(v4, 'function lmClockMs(') || '');
    if (ca < 0 || cb < 0 || !au || ms.some((m) => !m)) check('input code found (lmActiveUnit, window.core.act, _lmLifeInputEnd, feeds, split macros)', false);
    else {
        const code = au + '\nwindow.core = {' + v4.slice(ca, cb) + '\n};\nObject.assign(application, {\n' + ms.map((m) => m!.trim()).join(',\n') + '\n});\n' +
            'window._lmSplitDelay = function (n) { return 40 * n; };';
        const make = () => {
            const s = MB.scene(Object.assign({ players: 3 }, opt));
            MB.populate(s); s.step(2);
            const ctx = s.ctx as unknown as MbSceneCtx, LM = s.LM as unknown as Record<string, unknown> & { pause?: boolean; socket?: object; _connectSeq?: number; serverType?: string; flushSpecsData(): void }, log: string[] = [];
            /* the virtual clock (lib/test-helpers.ts advanceClock) */
            const clk: { now: number; timers: Array<{ id: number; f: () => void; at: number }>; frames: Array<(now: number) => void> } = { now: 0, timers: [], frames: [] };
            let tid = 0;
            ctx.performance = { now: () => clk.now };
            ctx.setTimeout = (f, d) => { clk.timers.push({ id: ++tid, f, at: clk.now + Math.max(0, +(d || 0) || 0) }); return tid; };
            ctx.clearTimeout = (id) => { const i = clk.timers.findIndex((t) => t.id === id); if (i >= 0) clk.timers.splice(i, 1); };
            ctx.requestAnimationFrame = (f) => { clk.frames.push(f); return clk.frames.length; };
            ctx.cancelAnimationFrame = () => { clk.frames = []; };
            ctx.$ = () => ({ hide: noop, show: noop });
            ctx.ogario = LM; ctx.resetonkeydown = noop; ctx.defaultmapsettings.macroFeeding = 10;
            vm.runInContext(code, s.ctx);
            const units = ctx.spects.filter((u): u is MbUnitObj => !!u && u.player);
            const name = (p: unknown): string => p === LM ? 'P1' : 'P' + (p as MbUnitObj).slotId;
            for (const p of [LM as unknown as MbUnitObj].concat(units)) {
                p.sendEject = function () { log.push(name(this) + ':eject'); };
                p.sendSplit = function () { log.push(name(this) + ':split'); };
                p._lmLife = 1;
            }
            LM.socket = {}; LM._connectSeq = 1; LM.serverType = 'agario';
            ctx.application._lmLifeStartAt = 5;
            const advance = (ms2: number): void => advanceClock(clk, ms2);
            const W = {
                s, ctx, LM, app: ctx.application, log, advance,
                unit: (slot: number): MbUnitObj => s.player(slot)!.unit as unknown as MbUnitObj,
                n: (who: string, from?: number): number => log.slice(from || 0).filter((x) => x.indexOf(who + ':') === 0).length,
                busy(slot: number): void {
                    ctx.lmSetMbUnit(slot === 1 ? 0 : W.unit(slot).number);
                    W.app.pause = true; LM.pause = true;
                    W.app.macroFeedPerm(true);
                    W.app.split16();
                    advance(30); W.app.crazyDoubleSplit(); advance(20);
                }
            };
            return W;
        };
        const ends: Record<string, (W: ReturnType<typeof make>) => void> = {
            death: (W) => W.s.kill(2),
            'lost socket': (W) => W.s.reconnect(2, { respawn: false }),
            removal: (W) => W.ctx.lmMbRemoveUnit(W.unit(2), 'removed'),
            'Multibox off': (W) => W.app.mbDisable(),
            /* the main connection's flushCellsData: the focus to P1, P1's life over, then flushSpecsData */
            'server change': (W) => { W.ctx.lmSetMbUnit(0); W.app._lmLifeStartAt = 0; W.LM.flushSpecsData(); }
        };
        for (const what of Object.keys(ends)) {
            const W = make();
            W.busy(2);
            const fedP2 = W.n('P2');
            ends[what](W);
            const lockNow = W.ctx.lockPosition, next = W.ctx.multiboxPlayerEnabled ? 'P' + W.ctx.getActiveSpect(W.ctx.multiboxPlayerEnabled).slotId : 'P1';
            const at = W.log.length;
            W.advance(1000);
            check('P2 controlled, its life ends (' + what + ') during Pause, permanent feed, a 16 split and a crazy double split: Pause, permanent feed and the aim lock end, nothing more sent (focus now ' + next + ')',
                fedP2 >= 5 && !W.app.pause && !W.LM.pause && W.app.feedIntervalPerm === null && lockNow === false && W.ctx.lockPosition === false && W.log.length === at,
                'P2 fed ' + fedP2 + ', pause ' + W.app.pause + ', perm ' + !!W.app.feedIntervalPerm + ', lock ' + lockNow + ', after: ' + W.log.slice(at).join());
            const before = W.log.length;
            W.ctx.core.split();
            check('    ... the player the focus went to (' + next + ') takes a new split', W.log.slice(before).join() === next + ':split', W.log.slice(before).join());
        }
        const bg: Record<string, (W: ReturnType<typeof make>) => void> = {
            death: (W) => W.s.kill(3),
            'lost socket': (W) => W.s.reconnect(3, { respawn: false }),
            removal: (W) => W.ctx.lmMbRemoveUnit(W.unit(3), 'removed')
        };
        for (const what of Object.keys(bg)) {
            const W = make();
            W.busy(2);
            W.app.macroFeed(true); /* a held E too */
            W.advance(5);
            const at = W.log.length;
            bg[what](W);
            const lockNow = W.ctx.lockPosition, focus = W.ctx.multiboxPlayerEnabled === W.unit(2).number;
            W.advance(300);
            check('P2 controlled, the background P3\'s ' + what + ': its Pause, permanent feed, held feed, 16 split and aim lock go on, nothing to anyone else',
                focus && W.app.pause && W.LM.pause && !!W.app.feedIntervalPerm && W.app.macroFeedActive && lockNow === true && W.n('P2', at) >= 20 &&
                W.log.filter((x) => x === 'P2:split').length === 6 && W.n('P1') === 0 && W.n('P3') === 0,
                'focus ' + W.ctx.multiboxPlayerEnabled + ', pause ' + W.app.pause + ', perm ' + !!W.app.feedIntervalPerm + ', held ' + W.app.macroFeedActive + ', lock ' + lockNow +
                ', P2 ' + W.n('P2', at) + ' / splits ' + W.log.filter((x) => x === 'P2:split').length + ', P1 ' + W.n('P1') + ', P3 ' + W.n('P3'));
        }
        {
            /* P1 controlled: Multibox off closes only background units */
            const W = make();
            W.busy(1);
            const at = W.log.length;
            W.app.mbDisable();
            W.advance(300);
            check('P1 controlled, Multibox off (the units were in the background): P1 keeps its Pause, permanent feed and split', W.app.pause && !!W.app.feedIntervalPerm &&
                W.n('P1', at) >= 10 && W.log.filter((x) => x === 'P1:split').length === 6 && W.n('P2') === 0 && W.n('P3') === 0,
                'pause ' + W.app.pause + ', perm ' + !!W.app.feedIntervalPerm + ', P1 ' + W.n('P1', at));
        }
        /* the phone's held Feed (LMmobile.js: _lmMobileFeedHeld, _lmMobileFeedStop = feedStop) */
        const phone = (W: ReturnType<typeof make>): () => boolean => {
            /* P2 controlled first, then the button pressed (a switch ends a held Feed) */
            W.ctx.lmSetMbUnit(W.unit(2).number);
            const st = { held: true };
            W.ctx._lmMobileFeedHeld = () => st.held;
            W.ctx._lmMobileFeedStop = () => { st.held = false; W.app.macroFeed(false); };
            W.app.macroFeed(true);
            W.advance(100);
            return () => st.held;
        };
        {
            const W = make(), held = phone(W), fed = W.n('P2');
            W.s.reconnect(2, { respawn: false });
            const at = W.log.length;
            W.advance(300);
            check('phone Feed held on P2, P2\'s socket closes (the focus to P1): the held Feed ends, P1 is not fed', fed >= 5 && !held() && !W.app.macroFeedActive && W.log.length === at,
                'P2 ' + fed + ', held ' + held() + ', after: ' + W.log.slice(at).join());
        }
        {
            const W = make(), held = phone(W);
            W.s.reconnect(3, { respawn: false });
            const at = W.log.length;
            W.advance(300);
            check('phone Feed held on P2, the background P3\'s socket closes: it goes on feeding P2', held() && W.app.macroFeedActive && W.n('P2', at) >= 10 && W.n('P1') === 0 && W.n('P3') === 0,
                'held ' + held() + ', P2 ' + W.n('P2', at));
        }
        {
            /* a switch by hand ends the phone Feed too (application._lmFocusInputEnd): held input never
             * goes on with the player switched to (it fed P3 before) */
            const W = make(), held = phone(W);
            W.ctx.lmSetMbUnit(W.unit(3).number);
            const at = W.log.length;
            W.advance(300);
            check('phone Feed held on P2, switched to P3 by hand: the held Feed ends, P3 and P2 are not fed', !held() && !W.app.macroFeedActive && W.log.length === at,
                'held ' + held() + ', after: ' + W.log.slice(at).join());
        }
    }
}

/* 10. MB-R12 / MB-R33: nothing of ours spawns by itself, and a world reset is no death.
 * application.autoResp (P1) with multibox units open follows "Background auto-respawn"
 * (mbAutoRespawn); a unit's respawn asked for while its socket connects / shakes hands spawns it
 * on that connection attempt only (a later reconnect's hello leaves it dead); ClearAll (18) and
 * ClearOwned (20) empty a living unit's own cells without a death at the next world update. */
{
    const ar = block(v4, '        autoResp() {');
    const mp = ['        _lmPlayButton(sel) {', '        _lmTriggerMenuPlay() {'].map((m) => block(v4, m)).filter(Boolean);
    if (!ar || mp.length < 2) { console.log('FAIL autoResp not found'); process.exit(1); }
    const resp = (units: unknown[], mbAuto: boolean): number => {
        const ctx: { console: { log(): void }; Date: DateConstructor; clicks: number; units: unknown[]; window?: unknown } = { console: { log: noop }, Date, clicks: 0, units };
        ctx.window = ctx;
        vm.createContext(ctx);
        vm.runInContext('var defaultmapsettings = { autoResp: true, mbAutoRespawn: ' + mbAuto + ' };\n' +
            'function lmMbUnits() { return window.units; }\n' +
            'function $(s) { return { length: 1, 0: { disabled: false }, stop() { return this; }, hide() { }, is() { return false; }, filter(fn) { return fn.call(this[0], 0, this[0]) ? this : { length: 0, filter() { return this; }, first() { return this; }, click() { } }; }, first() { return this; }, click() { window.clicks++; } }; }\n' +
            /* the menu's guest Play button (_lmTriggerMenuPlay presses a real, enabled one) */
            'var document = { getElementById() { return null; }, querySelectorAll(s) { return s === ".btn-play-guest" ? [{ disabled: false, closest() { return null; }, classList: { contains() { return false; } }, style: {} }] : []; } };\n' +
            'var app = { setAutoResp() { }, ' + mp.join(',\n') + ',\n' + ar + '\n};\napp.autoResp();', ctx);
        return ctx.clicks;
    };
    check('MB-R12 1. P1 dies, auto-respawn on, Background auto-respawn off, a multibox unit open: no Play', resp([{}], false) === 0, resp([{}], false));
    check('    ... Background auto-respawn on: Play once; no multibox unit: Play once (solo auto-respawn as before)', resp([{}], true) === 1 && resp([], false) === 1);

    const ctx: {
        console: { log(): void; warn(): void; error(): void }; Date: DateConstructor; Math: Math; JSON: JSON; Object: ObjectConstructor; Array: ArrayConstructor;
        Map: MapConstructor; Set: SetConstructor; Number: NumberConstructor; String: StringConstructor; Boolean: BooleanConstructor; Infinity: number; NaN: number; isFinite: typeof isFinite;
        setInterval: () => number; clearInterval: () => void; setTimeout: () => number; clearTimeout: () => void;
        toastr: { warning(): void; error(): void }; WebSocket: { CONNECTING: number; OPEN: number }; events: string[];
        buffer: { Buffer: new(b: unknown) => { b: unknown } };
        window?: unknown;
        Spect?: { prototype: MbUnitObj };
        spects?: MbUnitObj[];
        multiboxPlayerEnabled?: number | null;
        lmMbPlayers?: MbRegObj;
        defaultmapsettings?: { mbAutoRespawn: boolean; mbSwitchAfterDeath: boolean };
        legendmod?: { play: boolean; [k: string]: unknown };
    } = {
        console: { log: noop, warn: noop, error: noop }, Date, Math, JSON, Object, Array, Map, Set, Number, String, Boolean, Infinity, NaN, isFinite,
        setInterval: () => 1, clearInterval: noop, setTimeout: () => 1, clearTimeout: noop, toastr: { warning: noop, error: noop },
        WebSocket: { CONNECTING: 0, OPEN: 1 }, events: [], buffer: { Buffer: function (this: { b: unknown }, b: unknown) { this.b = b; } as unknown as new(b: unknown) => { b: unknown } }
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(sourcePaths.NET_TICK_PER_ENTRY + v4.slice(a, b), ctx);
    vm.runInContext(block(v4, 'function lmMbReleaseOwnLook(') || '', ctx);
    vm.runInContext('var legendmod = window.legendmod = { play: false, ws: "wss://x", multiBoxPlayerExists: true, playerCellsMulti: [], cells: [], foodMulti: [], viruses: [], indexedCells: {}, removedCells: [], selectBiggestCell: false };\n' +
        'var defaultmapsettings = window.defaultmapsettings = { mbAutoRespawn: false, mbSwitchAfterDeath: true };\n' +
        'var application = window.application = { showMenu() { }, hideMenu() { }, mbSlots: [0, 1], selectedOldProfile: 0 };\n' +
        'function lmMbPlayerEvent(type) { window.events.push(type); }\n' +
        'window.createLegendWebSocket = function () { return { readyState: 0, OPEN: 1, close() { } }; };\n' +
        'var profiles = [];\nfunction lmUnitCellId(id, n) { return id + n * 4294967296; }\n' + sp + '\nwindow.Spect = Spect;', ctx);
    const mk = (): MbUnitObj => {
        const u = Object.create(ctx.Spect!.prototype) as MbUnitObj;
        u.number = 1; u.player = true; u.socket = null; u.connectionGeneration = 1; u.integrity = false;
        u.resetConnectionState!();
        u.nicks = 0; u.sendOk = true;
        u.handleSendNick = function () { if (this.sendOk) this.nicks!++; return !!this.sendOk; };
        ctx.spects!.length = 0; ctx.spects!.push(u);
        return u;
    };
    /* dead after a life, Background auto-respawn off: it waits dead (_lmDeadIdle) */
    const dead = (u: MbUnitObj): void => { u.active = false; u._lmHasSpawned = true; u._lmLife = 1; u._lmDeadIdle = true; u._lmLastSpawnReq = 0; };
    /* its socket opens (onopen: the lifecycle step it writes) */
    const opened = (u: MbUnitObj): void => { (u.socket as { readyState: number }).readyState = 1; u.connectionOpened = true; u._lmUnitSync('socket open'); };
    /* the socket closes and the reconnect timer opens the next one */
    const drop = (u: MbUnitObj): void => { const s2 = u.socket!, g = u.connectionGeneration; u.onclose(s2, g); u.connect(); };
    {
        const u = mk(); u.connect(); dead(u);
        u.respawn();                         /* its socket is connecting */
        opened(u); u._lmSpawn('hello');       /* that socket's hello */
        check('MB-R12 2. respawn while the socket connects: that socket\'s hello spawns it (asked for)', u.nicks === 1, u.nicks);
    }
    {
        const u = mk(); u.connect(); dead(u);
        u.respawn();                         /* connecting */
        drop(u); opened(u); u._lmSpawn('hello');
        check('MB-R12 2. respawn while the socket connects, that socket drops before its hello: the reconnect\'s hello spawns nothing, it waits dead',
            u.nicks === 0 && u._lmDeadIdle === true, u.nicks + ' ' + u._lmDeadIdle);
    }
    {
        const u = mk(); u.connect(); dead(u);
        u.integrity = true; opened(u);          /* open, no client key / hello yet */
        u.respawn();
        u.integrity = false; drop(u); opened(u); u._lmSpawn('hello');
        check('    ... respawn while its handshake is pending, then a drop and reconnect: no spawn', u.nicks === 0 && u._lmDeadIdle === true, u.nicks + ' ' + u._lmDeadIdle);
    }
    {
        const u = mk(); u.connect(); dead(u); opened(u);
        u.sendOk = false; u.respawn();          /* the request could not be sent */
        u.sendOk = true; drop(u); opened(u); u._lmSpawn('hello');
        check('    ... a respawn whose request went nowhere, then a reconnect: no spawn (the dead wait is back)', u.nicks === 0 && u._lmDeadIdle === true, u.nicks + ' ' + u._lmDeadIdle);
    }
    {
        const u = mk(); u.connect(); dead(u); u.socket = null; u.connectionOpened = false; LCW.put(ctx.lmMbPlayers as unknown as Parameters<typeof LCW.put>[0], u);
        u.respawn();                         /* no socket: respawn opens one */
        opened(u); u._lmSpawn('hello');
        check('    ... respawn with no socket: the socket it opens spawns it at its hello', u.nicks === 1, u.nicks);
    }
    /* MB-R33: a living unit with one own cell, its socket open */
    const alive = (): MbUnitObj => {
        const u = mk(); u.connect(); opened(u);
        u.active = true; u._lmHasSpawned = true; u._lmLife = 1;
        u.getOwnPlayerCells().push({ id: 1, spectator: 1 });
        LCW.put(ctx.lmMbPlayers as unknown as Parameters<typeof LCW.put>[0], u);
        /* a whole world update (updateCells: true once applied; false refused, MB-R38) */
        u.updateCells = () => true; u.beforecalculation = noop;
        u.decompressMessage = () => ({ length: 1, readUInt8: () => 16 });
        u.terms = [];
        const t = u.terminate; u.terminate = function (r?: string) { this.terms!.push(r || 'death'); return t.call(this, r); };
        ctx.multiboxPlayerEnabled = 1; ctx.events.length = 0;
        return u;
    };
    const op = (u: MbUnitObj, code: number): void => { const v = new DataView(new ArrayBuffer(1)); v.setUint8(0, code); u.handleMessage(v); };
    for (const [name, code] of [['ClearAll (18)', 18], ['ClearOwned (20)', 20]] as const) {
        const u = alive();
        op(u, code);
        const cleared = u.getOwnPlayerCells().length === 0;
        op(u, 16);                           /* a raw world update, no own cell in it */
        op(u, 255);                          /* a compressed one (255 -> 16) */
        check('MB-R33 ' + name + ' then world updates with no own cell: no terminate(\'death\'), no playerDied, the focus stays, it still lives',
            cleared && u.terms!.length === 0 && ctx.events.indexOf('playerDied') < 0 && ctx.multiboxPlayerEnabled === 1 && u.active === true,
            [cleared, u.terms!.join(), ctx.events.join(), ctx.multiboxPlayerEnabled, u.active].join(' | '));
        u.getOwnPlayerCells().push({ id: 2, spectator: 1 }); op(u, 16);   /* its cells come back */
        u.getOwnPlayerCells().length = 0; op(u, 16);                       /* then its last one is eaten */
        check('    ... its cells come back, then its last one goes: that is its death (terminate, playerDied)', u.terms!.join() === 'death' && ctx.events.indexOf('playerDied') >= 0 && u.active === false, u.terms!.join() + ' ' + ctx.events.join());
    }
    {
        /* MB-H1: the same with the real beforecalculation ("Auto-switch focus after death" on): its
         * "lost" branch moved the focus to the fallback during the reset and it stayed there after
         * the cells came back (with P1 dead too: input went to the dead P1). A real death and a
         * unit lost without a reset still move it. */
        const real = (u: MbUnitObj): MbUnitObj => {
            Reflect.deleteProperty(u, 'beforecalculation'); u.calculatePlayerMassAndPosition = noop;
            u.mapOffsetFixed = true; u.openSecond = true; u._lmSpawnedOnce = true; u._lmCentreLife = 1;
            return u;
        };
        for (const play of [true, false]) for (const code of [18, 20]) {
            ctx.legendmod!.play = play;
            const u = real(alive());
            op(u, code); op(u, 16);
            const during = ctx.multiboxPlayerEnabled;
            u.getOwnPlayerCells().push({ id: 2, spectator: 1 }); op(u, 16);
            const back = ctx.multiboxPlayerEnabled;
            u.getOwnPlayerCells().length = 0; op(u, 16);
            check('MB-H1 opcode ' + code + ' (P1 ' + (play ? 'playing' : 'dead') + '), real beforecalculation: the focus stays on the unit during the reset and after its cells come back; its real death then moves it',
                during === 1 && back === 1 && u.active === false && ctx.multiboxPlayerEnabled !== 1, [during, back, u.active, ctx.multiboxPlayerEnabled].join(' | '));
            const l = real(alive());
            op(l, code); l._lmResetAt = Date.now() - 6000; op(l, 16);
            check('    ... its cells never come back (past the reset grace): lost, the focus moves', l.active === false && ctx.multiboxPlayerEnabled !== 1, l.active + ' ' + ctx.multiboxPlayerEnabled);
            const n = real(alive());
            op(n, 16); n.getOwnPlayerCells().length = 0; op(n, 16);
            check('    ... no reset: a world update that leaves no own cell moves the focus', n.active === false && ctx.multiboxPlayerEnabled !== 1, n.active + ' ' + ctx.multiboxPlayerEnabled);
        }
        ctx.legendmod!.play = false;
        const u = alive();
        op(u, 16); u.getOwnPlayerCells().length = 0; op(u, 16);
        check('    ... no reset: a world update that leaves no own cell is still its death', u.terms!.join() === 'death', u.terms!.join());
        const r = alive();
        op(r, 18); op(r, 16); r._lm102(62);
        check('    ... a game over while a reset left it without own cells: its death', r.terms!.join() === 'death' && r.active === false, r.terms!.join());
    }
    /* MB-R38 (P0-A): a world update the parser refused (updateCells false: cut short; an opcode 255
     * block that throws, decodes to nothing, or holds an unknown inner opcode) is no evidence of a
     * death: past the reset grace, without own cells, the unit lives on until a whole update; a
     * whole border recalculates, a cut one does not */
    {
        const u = alive();
        op(u, 18);
        u._lmResetAt = Date.now() - 6000;
        u.updateCells = () => false;
        const st38 = { calc: 0, arms: 0 };
        u.beforecalculation = () => { st38.calc++; };
        u._lmArmAutoResp = () => { st38.arms++; return true; };
        u._lmWorldAt = 5;
        op(u, 16); op(u, 255);
        u.decompressMessage = () => { throw new Error('bad block'); }; op(u, 255);
        u.decompressMessage = () => ({ length: 0, readUInt8: () => 16 }); op(u, 255);
        u.decompressMessage = () => ({ length: 1, readUInt8: () => 99 }); op(u, 255);
        u.decompressMessage = () => ({ length: 10, readUInt8: () => 64, readDoubleLE: () => 0 }); op(u, 255);
        check('MB-R38 refused world updates past the reset grace (opcode 16, 255, a block that throws / decodes to nothing / unknown inner opcode / cut border): no death, no auto-respawn, no recalculation, _lmWorldAt kept',
            u.active === true && u.terms!.length === 0 && st38.arms === 0 && st38.calc === 0 && u._lmWorldAt === 5 && ctx.events.indexOf('playerDied') < 0,
            [u.active, u.terms!.join(), st38.arms, st38.calc, u._lmWorldAt].join(' | '));
        u.mapOffsetFixed = true;
        u.decompressMessage = () => ({ length: 33, readUInt8: () => 64, readDoubleLE: () => 0 }); op(u, 255);
        check('    ... a whole border (255 -> 64): recalculated once, still alive', st38.calc === 1 && u.active === true && u.terms!.length === 0, st38.calc + ' ' + u.terms!.join());
        u.decompressMessage = () => ({ length: 1, readUInt8: () => 16 });
        u.updateCells = () => true;
        op(u, 255);
        check('    ... then a whole world update with no own cell: its death', u.terms!.join() === 'death' && u.active === false && st38.calc === 2, u.terms!.join() + ' ' + st38.calc);
    }
    /* MB-R33 (P0-B): a compressed game over of an earlier life, inflated while the current life's
     * world reset left it without own cells, does not end the current life (it was checked only
     * after the reset branch had killed it); one of the current life still does, once */
    {
        const u = alive();
        op(u, 18);
        u._lmLife = 2;
        const st33 = { arms: 0 };
        u._lmArmAutoResp = () => { st33.arms++; return true; };
        const idle = u._lmDeadIdle;
        u._lm102(62, { life: 1, active: true });
        check('MB-R33 a game over of an earlier life during the current life\'s reset: no death, no dead wait, no auto-respawn',
            u.active === true && u.terms!.length === 0 && u._lmDeadIdle === idle && st33.arms === 0, [u.active, u.terms!.join(), u._lmDeadIdle, st33.arms].join(' | '));
        u._lm102(62, { life: 2, active: true });
        u._lm102(62, { life: 2, active: true });
        check('    ... one of the current life: its death, once (a repeated one ends nothing more)', u.terms!.join() === 'death' && u.active === false, u.terms!.join());
        /* a reset of an earlier socket of this unit is no authority on this one */
        const s = alive();
        op(s, 18);
        s.connectionGeneration++; LCW.put(ctx.lmMbPlayers as unknown as Parameters<typeof LCW.put>[0], s); /* the fixture's next socket, written as its flags give */
        s._lm102(62, { life: 1, active: true });
        check('    ... a reset left by an earlier generation: a game over read while it lived ends nothing', s.active === true && s.terms!.length === 0, s.terms!.join());
    }
}

/* 10a. MB-R12 (handoff 2026-11-30 section 8): the bare play() of application._lmMbStart / _lmMbFocus
 * (P1 dead) is the page's global play() of modules/server/server-search.js (loaded by LMexpress.js
 * and LMexpress.html before the engine): a click on the menu's Play button (data-itr="page_play",
 * class btn-play), whose handler (application.setMainButtons) runs app.onPlay() with its gate
 * (jQuery skips a disabled button). Not an undefined name (no ReferenceError). */
{
    const ss = read(_lmResolvePath('LMexpress/modules/server/server-search.js'));
    const clicks: string[] = [];
    const c: { console: Console; Object: ObjectConstructor; $: (sel: string) => { click(): void }; window?: unknown; play?: () => void } = {
        console, Object, $: (sel) => ({ click: () => { clicks.push(sel); } })
    };
    c.window = c;
    vm.createContext(c);
    testHelpers.loadNamespace(c);
    let threw: unknown = null;
    try { vm.runInContext(ss, c); } catch (e) { threw = e; }
    if (!threw && typeof c.play === 'function') c.play();
    check('MB-R12 window.play (server-search.js) exists and clicks the Play button', !threw && typeof c.play === 'function' && clicks.join() === '*[data-itr="page_play"]',
        threw instanceof Error ? threw.message : clicks.join());
    const loader = fs.readFileSync(path.join(root, 'LMexpress', 'LMexpress.js'), 'utf8'), html = read(_lmResolvePath('LMexpress/LMexpress.html'));
    const menu = read(_lmResolvePath('LMexpress/engine/core/app/app-play-controls.js')), core = read(_lmResolvePath('LMexpress/engine/core/app/app-multibox.js'));
    const btn = /<button[^>]*class="[^"]*\bbtn-play\b[^"]*"[^>]*data-itr="page_play"/.test(html);
    /* an optional JSDoc comment before the handler (e.g. a @this tag) does not change the binding */
    const onPlay = /\$\(document\)\.on\("click", "\.btn-play", (?:\/\*\*[^*]*\*\/ )?function \(\) \{[\s\S]*?app\.onPlay\(\);/.test(menu);
    check('    ... loaded by LMexpress.js and LMexpress.html; the Play button is .btn-play, its handler app.onPlay(); _lmMbStart / _lmMbFocus call it only while P1 is dead',
        loader.indexOf("'server/server-search.js'") >= 0 && html.indexOf('/modules/server/server-search.js"') >= 0 && btn && onPlay &&
        /if \(!legendmod\.play\) \{\s*play\(\);/.test(core) && /if \(!legendmod\.play && !window\.multiboxPlayerEnabled\) \{\s*play\(\);/.test(core), [btn, onPlay].join());
}

/* 10b. MB-R12: the player's own choice of a dead player (application._lmMbFocus: the roster, the
 * switch keys) is a manual respawn; nothing automatic reaches that path. On the scene with the
 * real code (Full Map off and on), counted on _lmMbFocus, Spect.respawn, _lmSpawn('manual'), play()
 * and every spawn request (Background auto-respawn off): the focus switch after a death (the main
 * player's, onPlayerDeath, and a unit's, terminate), the camera fallback of a lost socket
 * (onclose: alive, or dead in focus with "Auto-switch focus after death" off), the reconnect and its
 * hello, a focus handed over later (lmMbFocusLater: an unverified unit takes it once placed), and
 * the delayed respawn of a previous life (the manual one waiting for the 2 s limit, the death's
 * auto-respawn fallback) running after that life ended, a new life or a new socket. */
{
    const onclose = block(sp, '    onclose(socket, generation) {');
    if (!onclose) check('MB-R12 spect.js onclose found', false);
    else for (const fullMap of [false, true]) {
        const tag = fullMap ? ' (Full Map on)' : ' (Full Map off)';
        const mk = () => {
            const s = MB.scene({ players: 4, fullMap, v4: process.argv[2], sp: process.argv[3], app: true });
            MB.populate(s);
            const c = s.ctx as unknown as MbSceneCtx, app = c.application, U = c.Unit.prototype, timers: Array<(() => void) | null> = [];
            vm.runInContext('Unit.prototype.onclose = (class { ' + onclose + ' }).prototype.onclose;\n' +
                'Unit.prototype.flushCellsData = function () { }; Unit.prototype._lmDropLooks = function () { };\n' +
                'Unit.prototype.resetConnectionState = function () { this.openSecond = false; this.connectionOpened = false; };', s.ctx);
            s.step(2);
            app.mbSelectPlayer(1);
            const r = { focus: 0, respawn: 0, manual: 0, play: 0, req: 0 };
            const f0 = app._lmMbFocus as (...a: unknown[]) => unknown;
            app._lmMbFocus = function (this: unknown, ...args: unknown[]) { r.focus++; return f0.apply(this, args); };
            const r0 = U.respawn as (...a: unknown[]) => unknown;
            U.respawn = function (this: unknown, ...args: unknown[]) { r.respawn++; return r0.apply(this, args); };
            const s0 = U._lmSpawn as (...a: unknown[]) => unknown;
            U._lmSpawn = function (this: unknown, kind: unknown, ...rest: unknown[]) { if (kind === 'manual') r.manual++; return s0.apply(this, [kind, ...rest]); };
            const h0 = U.handleSendNick as (...a: unknown[]) => boolean;
            U.handleSendNick = function (this: unknown, ...args: unknown[]) { r.req++; return h0.apply(this, args); };
            const p0 = c.play as (...a: unknown[]) => unknown;
            c.play = function (this: unknown, ...args: unknown[]) { r.play++; return p0.apply(this, args); };
            /* timers kept: the delayed callbacks run when the test says */
            c.setTimeout = (fn) => { timers.push(fn); return timers.length; };
            c.clearTimeout = (id) => { if (id > 0) timers[id - 1] = null; };
            const runTimers = (): void => { const t2 = timers.splice(0); t2.forEach((fn) => fn && fn()); };
            const reset = (): void => { r.focus = r.respawn = r.manual = r.play = r.req = 0; };
            const none = (): boolean => !r.focus && !r.respawn && !r.manual && !r.play && !r.req;
            const str = (): string => 'focus ' + r.focus + ', respawn ' + r.respawn + ', manual ' + r.manual + ', play ' + r.play + ', requests ' + r.req;
            return { s, c, app, r, reset, none, str, runTimers, u: (slot: number): MbUnitObj => s.player(slot)!.unit as unknown as MbUnitObj };
        };
        for (const sw of [true, false]) {
            const t = mk(), swt = sw ? '' : ' (auto-switch off)';
            t.c.defaultmapsettings.mbSwitchAfterDeath = sw;
            t.reset();
            t.s.kill(1); t.s.step(2);
            const afterP1 = t.s.focus();
            t.s.kill(2); t.s.step(2); t.s.kill(3); t.s.step(2); t.s.kill(4); t.s.step(3);
            check('MB-R12 automatic focus switch: P1, P2, P3, P4 die in turn' + swt + ': the focus follows (' + afterP1 + '), nothing spawns, Play never runs' + tag,
                (!sw || afterP1 === t.u(2).number) && t.none() && t.s.LM.play === false && [2, 3, 4].every((k2) => !t.u(k2).active), t.str());
        }
        {
            const t = mk(), p2 = t.u(2), p3 = t.u(3);
            t.app.mbSelectPlayer(2); t.s.step(2);
            t.reset();
            const s2 = p2.socket = {};
            p2.onclose(s2, p2.connectionGeneration);
            const fb = t.s.focus();
            t.s.reconnect(2); t.s.step(3);
            p2.socket = {}; p2._lmSpawn('hello'); t.s.step(2);
            check('MB-R12 camera fallback: the living P2 in focus loses its socket: the focus to P1 (' + fb + '); its reconnect and hello take no manual path' + tag,
                fb === 0 && t.r.focus === 0 && t.r.respawn === 0 && t.r.manual === 0 && t.r.play === 0, t.str());
            t.c.defaultmapsettings.mbSwitchAfterDeath = false;
            t.app.mbSelectPlayer(3); t.s.step(2);
            t.s.kill(3); t.s.step(2);
            const kept = t.s.focus();
            t.reset();
            const s3 = p3.socket = {};
            p3.onclose(s3, p3.connectionGeneration);
            const fb3 = t.s.focus();
            t.s.reconnect(3, { respawn: false });
            p3.socket = {}; p3._lmSpawn('hello'); t.s.step(3);
            check('    ... P3 dead in focus (auto-switch off: kept, ' + (kept === p3.number) + '), its socket lost: the focus moves on (' + fb3 + '); the reconnect\'s hello leaves it dead, no respawn' + tag,
                kept === p3.number && fb3 !== p3.number && t.none() && !p3.active, t.str());
        }
        {
            const t = mk(), p2 = t.u(2);
            t.s.kill(3); t.s.kill(4); t.s.step(2);
            p2._lmPlaced = false; p2.transformReady = function () { return !!this._lmPlaced; };
            t.reset();
            t.s.kill(1); t.s.step(2);
            const waited = t.s.focus();
            p2._lmPlaced = true; t.s.step(3);
            check('MB-R12 focus handed over later: P1 dies, only an unverified P2 lives: it takes the focus once placed (' + waited + ' -> ' + t.s.focus() + '), no spawn, no Play' + tag,
                t.s.focus() === p2.number && t.none(), t.str());
        }
        {
            const t = mk(), p2 = t.u(2);
            t.s.kill(2);
            p2._lmLastSpawnReq = Date.now();
            t.app.mbSelectPlayer(2);
            const pend = p2._lmManualPend();
            const lifeEnds: Array<[string, () => void]> = [
                ['a new life of P2 that ended since', () => { p2.active = true; p2._lmLife = (p2._lmLife || 0) + 1; p2.active = false; }],
                ['a new socket of P2 since', () => { p2.connectionGeneration++; p2.socket = {}; }]
            ];
            for (const [what, change] of lifeEnds) {
                if (!p2._lmManualPend()) { p2._lmLastSpawnReq = Date.now(); t.app.mbSelectPlayer(1); t.app.mbSelectPlayer(2); }
                const armed = p2._lmManualPend();
                t.reset();
                change();
                t.runTimers();
                check('MB-R12 previous life: the respawn asked for (waiting for the 2 s limit: ' + (pend && armed) + '), ' + what + ': its delayed run sends nothing' + tag,
                    pend && armed && t.none() && !p2.active, t.str());
            }
            /* the control: the same life and socket, the limit passed: that run is the manual respawn */
            p2._lmLastSpawnReq = Date.now(); t.app.mbSelectPlayer(1); t.app.mbSelectPlayer(2);
            t.reset(); p2._lmLastSpawnReq = 0; t.runTimers();
            check('    ... (control: P2\'s life and socket unchanged, the 2 s passed: its run is the one manual respawn, ' + t.str() + ')' + tag, t.r.manual === 1 && t.r.req === 1);
            const p3 = t.u(3);
            t.c.defaultmapsettings.mbAutoRespawn = true;
            t.s.kill(3);
            const auto = p3._lmArmAutoResp(0);
            t.reset();
            p3.active = true; p3._lmLife = (p3._lmLife || 0) + 1; p3.active = false;
            t.runTimers();
            check('    ... the auto-respawn fallback of P3\'s death (armed ' + auto + '), a new life ended since: its delayed run sends nothing, no manual path' + tag,
                auto === true && t.none(), t.str());
        }
    }
}

/* 10c. LC: the observe-only player lifecycle (mb-players.js lmMbPlayers.unitState / checkInvariants /
 * unitStepOk) over the real spect.js, on the section 10 scenarios (a respawn while the socket
 * connects, a drop before its hello, a refused request, ClearAll / ClearOwned and the death after the
 * cells came back, Background auto-respawn off and on): no invariant broken after any step (count 0)
 * and every state change in the planned transition table. Nothing here changes what the code does.
 * P0: the two reproductions of the handoff 2026-11-30 (section 2, a rejected world update after the
 * reset grace; section 3, a game over of an older life during a reset) make a step the table forbids
 * on this master. LC_P0_OPEN says they are still open: their checks EXPECT that illegal step. When the
 * HP0 fix is merged set both to false: the same checks then require the unit to stay as it was. */
{
    const LC_P0_OPEN: { A: boolean; B: boolean } = { A: false, B: false };
    const ctx: {
        console: { log(): void; warn(): void; error(): void }; Date: DateConstructor; Math: Math; JSON: JSON; Object: ObjectConstructor; Array: ArrayConstructor;
        Map: MapConstructor; Set: SetConstructor; Number: NumberConstructor; String: StringConstructor; Boolean: BooleanConstructor; Infinity: number; NaN: number; isFinite: typeof isFinite;
        setInterval: () => number; clearInterval: () => void; setTimeout: () => number; clearTimeout: () => void;
        toastr: { warning(): void; error(): void }; WebSocket: { CONNECTING: number; OPEN: number }; events: string[];
        master: { clientVersion: number; protocolVersion: number };
        buffer: { Buffer: new(b: Uint8Array) => Buffer };
        window?: unknown;
        Spect?: { prototype: MbUnitObj };
        spects?: MbUnitObj[];
        lmMbPlayers?: MbRegObj;
        defaultmapsettings?: { mbAutoRespawn: boolean; mbSwitchAfterDeath: boolean };
        legendmod?: { indexedCells: Record<string, unknown>; [k: string]: unknown };
        lmSetMbUnit?: (n: number) => void;
        lmMbStatus?: (u: MbUnitObj, written?: boolean) => string;
        stepWarned?: Record<string, unknown>;
        multiboxPlayerEnabled?: number | null;
    } = {
        console: { log: noop, warn: noop, error: noop }, Date, Math, JSON, Object, Array, Map, Set, Number, String, Boolean, Infinity, NaN, isFinite,
        setInterval: () => 1, clearInterval: noop, setTimeout: () => 1, clearTimeout: noop, toastr: { warning: noop, error: noop },
        WebSocket: { CONNECTING: 0, OPEN: 1 }, events: [], master: { clientVersion: 1, protocolVersion: 1 },
        /* real bytes: the world update preflight (LM._lmWorldWalk) reads them */
        buffer: { Buffer: function (b: Uint8Array) { return Buffer.from(b); } as unknown as new(b: Uint8Array) => Buffer }
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(sourcePaths.NET_TICK_PER_ENTRY + v4.slice(a, b), ctx);
    vm.runInContext(block(v4, 'function lmMbReleaseOwnLook(') || '', ctx);
    vm.runInContext('var legendmod = window.legendmod = { play: false, ws: "wss://x", multiBoxPlayerExists: true, playerCellsMulti: [], cells: [], foodMulti: [], viruses: [], indexedCells: {}, removedCells: [], selectBiggestCell: false };\n' +
        'var defaultmapsettings = window.defaultmapsettings = { mbAutoRespawn: false, mbSwitchAfterDeath: true };\n' +
        'var application = window.application = { showMenu() { }, hideMenu() { }, mbSlots: [0, 1], selectedOldProfile: 0 };\n' +
        'function lmMbPlayerEvent(type) { window.events.push(type); }\n' +
        'window.createLegendWebSocket = function () { return { readyState: 0, OPEN: 1, close() { }, send() { } }; };\n' +
        'var profiles = [];\nfunction lmUnitCellId(id, n) { return id + n * 4294967296; }\n' +
        (block(v4, 'function lmSendViewBytes(') || '') + '\n' + (block(v4, 'function lmSendCipherSequence(') || '') + '\n' + (block(v4, 'function lmApplyMassThresholds(') || '') + '\n' + sp + '\nwindow.Spect = Spect;', ctx);
    /* the core's world update walk: Spect.updateCells walks with it */
    Object.assign(ctx.legendmod!, vm.runInContext(differential.worldWalk(v4), ctx) as Record<string, unknown>);
    const R = ctx.lmMbPlayers!;
    /* AUTH-1 (10d): every step the real code writes, for the coverage of the transition table */
    const rec = LCW.attach(ctx as unknown as Parameters<typeof LCW.attach>[0]);
    check('LC: lmMbPlayers.unitState / checkInvariants / unitStepOk found (mb-players.js)',
        R && typeof R.unitState === 'function' && typeof R.checkInvariants === 'function' && typeof R.unitStepOk === 'function');
    if (R && typeof R.unitState === 'function') {
        const nm = (st: number): string => R.stateNames[st];
        /* a unit in slot 2 of the registry, as addBox makes it (the registry emptied first) */
        const mk = (): MbUnitObj => {
            R.releaseAll();
            ctx.spects!.length = 0;
            const r = R.reserve();
            const u = Object.create(ctx.Spect!.prototype) as MbUnitObj;
            u.number = 1; u.player = true; u.socket = null; u.connectionGeneration = 1; u.integrity = false;
            u.slotId = r.slotId; u.slotEpoch = r.slotEpoch;
            u.resetConnectionState!();
            u.nicks = 0; u.sendOk = true;
            u.handleSendNick = function () { if (this.sendOk) this.nicks!++; return !!this.sendOk; };
            ctx.spects!.push(u);
            R.attach(u);
            ctx.lmSetMbUnit!(0);
            return u;
        };
        /* the steps of one scenario: each state change checked against the table, the invariants after
         * each; the state the real code wrote (_lmUnitState, its one writer lmMbPlayers.unitTo) equals
         * the one its flags give (unitState), and the writer counted no illegal step */
        const roster = [0, 0];
        type StepFn = (u: MbUnitObj, why: string, fn?: () => void) => number;
        const run = (title: string, body: (step: StepFn) => unknown): unknown => {
            const bad: string[] = [], broken: string[] = [], drift: string[] = [], ill0 = R.illegalSteps;
            const step: StepFn = (u, why, fn) => {
                const s0 = R.unitState(u);
                if (fn) fn();
                const s1 = R.unitState(u);
                if (!R.unitStepOk(s0, why, s1)) bad.push(nm(s0) + ' -' + why + '-> ' + nm(s1));
                const n = R.checkInvariants();
                if (n) broken.push(why + ': ' + R.invNames[R.invFirst]);
                if (u._lmUnitState !== s1 || R.stateDrift()) drift.push(why + ': written ' + nm(u._lmUnitState!) + ', flags ' + nm(s1));
                /* AUTH-2: the roster's status from the written state (offline: FAILED / REMOVED) = from the flags */
                const st = ctx.lmMbStatus!(u, true);
                roster[0]++; if (st === 'offline') roster[1]++;
                if (st !== ctx.lmMbStatus!(u)) drift.push(why + ': roster status written ' + st + ', flags ' + ctx.lmMbStatus!(u));
                return s1;
            };
            const out = body(step);
            check('LC ' + title + ': invariants 0 after every step, every step in the planned table', !bad.length && !broken.length, bad.concat(broken).join('; '));
            check('    ... SM: the written state equals the derived one after every step (also the roster\'s status read from it), no illegal step counted', !drift.length && R.illegalSteps === ill0,
                drift.join('; ') + ' illegal ' + (R.illegalSteps - ill0) + ' ' + Object.keys(ctx.stepWarned || {}).join());
            return out;
        };
        /* fixture flags written by hand: the state they give is written as the code would have (the scenario starts there) */
        const fix = (u: MbUnitObj): void => { u._lmUnitState = R.unitState(u); };
        const dead = (u: MbUnitObj): void => { u.active = false; u._lmHasSpawned = true; u._lmLife = 1; u._lmDeadIdle = true; u._lmLastSpawnReq = 0; fix(u); };
        /* the socket opens: the real onopen (its handshake, connectionOpened) */
        const opened = (u: MbUnitObj): void => { (u.socket as { readyState: number }).readyState = 1; u.onopen(); };
        const close = (u: MbUnitObj): void => { const s2 = u.socket!, g = u.connectionGeneration; u.onclose(s2, g); };
        run('MB-R12 respawn while the socket connects, its hello spawns it', (step) => {
            const u = mk();
            step(u, 'connect', () => u.connect()); dead(u);
            step(u, 'respawn', () => u.respawn());
            step(u, 'socket open', () => opened(u));
            const s = step(u, 'hello', () => u._lmSpawn('hello'));
            check('    ... states: RESPAWN_REQUESTED after its hello\'s spawn', nm(s) === 'RESPAWN_REQUESTED' && u.nicks === 1, nm(s));
        });
        run('MB-R12 respawn while connecting, a drop before its hello, the reconnect\'s hello', (step) => {
            const u = mk();
            step(u, 'connect', () => u.connect()); dead(u);
            step(u, 'respawn', () => u.respawn());
            const r = step(u, 'socket close', () => close(u));
            step(u, 'retry timer', () => u.connect());
            step(u, 'socket open', () => opened(u));
            const s = step(u, 'hello', () => u._lmSpawn('hello'));
            check('    ... states: RECONNECTING after the drop, DEAD_IDLE after the reconnect\'s hello', nm(r) === 'RECONNECTING' && nm(s) === 'DEAD_IDLE' && u.nicks === 0, nm(r) + ' ' + nm(s));
        });
        run('MB-R12 a respawn whose request went nowhere', (step) => {
            const u = mk();
            step(u, 'connect', () => u.connect()); dead(u); opened(u);
            u.sendOk = false;
            const s = step(u, 'respawn', () => u.respawn());
            check('    ... state: DEAD_IDLE (the dead wait back)', nm(s) === 'DEAD_IDLE', nm(s));
        });
        /* a living unit with one own cell, its socket open (section 10's MB-R33 fixture) */
        const alive = (): MbUnitObj => {
            const u = mk(); u.connect(); opened(u);
            u.active = true; u._lmHasSpawned = true; u._lmLife = 1;
            u.getOwnPlayerCells().push({ id: 1, spectator: 1 });
            /* an accepted world update (HP0: updateCells returns true only for one applied whole) */
            u.updateCells = () => true; u.beforecalculation = noop;
            u.decompressMessage = () => ({ length: 1, readUInt8: () => 16 });
            ctx.lmSetMbUnit!(1);
            fix(u);
            return u;
        };
        const op = (u: MbUnitObj, code: number): void => { const v = new DataView(new ArrayBuffer(1)); v.setUint8(0, code); u.handleMessage(v); };
        for (const auto of [false, true]) for (const [name, code] of [['ClearAll (18)', 18], ['ClearOwned (20)', 20]] as const) {
            ctx.defaultmapsettings!.mbAutoRespawn = auto;
            run('MB-R33 ' + name + ', world updates, its cells back, then its death (Background auto-respawn ' + (auto ? 'on' : 'off') + ')', (step) => {
                const u = alive();
                const r = step(u, 'world reset', () => op(u, code));
                step(u, 'world update', () => op(u, 16));
                step(u, 'world update', () => op(u, 255));
                const b2 = step(u, 'cells back', () => { u.getOwnPlayerCells().push({ id: 2, spectator: 1 }); op(u, 16); });
                const d = step(u, 'world update', () => { u.getOwnPlayerCells().length = 0; op(u, 16); });
                check('    ... states: RESET_WAIT, ALIVE, then ' + (auto ? 'RESPAWN_REQUESTED' : 'DEAD_IDLE'),
                    nm(r) === 'RESET_WAIT' && nm(b2) === 'ALIVE' && nm(d) === (auto ? 'RESPAWN_REQUESTED' : 'DEAD_IDLE'), [r, b2, d].map(nm).join(' '));
            });
        }
        ctx.defaultmapsettings!.mbAutoRespawn = false;
        run('MB-R33 a game over of the same life during a reset: its death', (step) => {
            const u = alive();
            step(u, 'world reset', () => op(u, 18));
            const s = step(u, 'game over', () => u._lm102(62, { life: 1, active: true }));
            check('    ... state: DEAD_IDLE', nm(s) === 'DEAD_IDLE', nm(s));
        });
        /* the invariants see a broken combination (each kind once, on a copy of a sound state) */
        {
            const u = alive();
            const kFn = (f: () => void, undo: () => void): string => { f(); const n = R.checkInvariants(), w = R.invNames[R.invFirst]; undo(); return n ? w : ''; };
            const seen = [
                kFn(() => { u.socket = null; }, () => { u.socket = { readyState: 1, OPEN: 1, close() { } }; }),
                kFn(() => { u._lmResetGen = u.connectionGeneration - 1; }, () => { u._lmResetGen = 0; }),
                kFn(() => { u._lmRemoved = true; }, () => { u._lmRemoved = false; }),
                /* activeSlot is read-only (its getter over _activeSlot, written by lmSetMbUnit): the field itself bent */
                kFn(() => { R._activeSlot = 3; }, () => { R._activeSlot = 2; }),
                kFn(() => { u._lmWorldAt = Date.now(); u.getOwnPlayerCells().length = 0; }, () => { u._lmWorldAt = 0; u.getOwnPlayerCells().push({ id: 1, spectator: 1 }); }),
                kFn(() => { u._lmSpawnGen = u.connectionGeneration + 5; }, () => { u._lmSpawnGen = 0; })
            ];
            check('LC: the checker counts a broken combination (aliveNoSocket, staleReset, removedHolds, focusInvalid, aliveNoCells, genAhead)',
                seen.join() === 'aliveNoSocket,staleReset,removedHolds,focusInvalid,aliveNoCells,genAhead' && R.checkInvariants() === 0, seen.join());
        }
        /* P0-A (handoff section 2, MB-R38): the reset grace over, a world update the real parser
         * rejects (cut short: LM._lmWorldWalk < 0, _lmBadWorldUpdate) is no evidence of a death */
        {
            const u = alive();
            /* an agar.io socket of a living unit: its cipher key and hello came before its spawn */
            u.integrity = true; u.clientKey = 7; u._lmHello = true; fix(u);
            delete u.updateCells;                  /* the real Spect.updateCells */
            op(u, 18); u._lmResetAt = Date.now() - 6000;
            const s0 = R.unitState(u), bad0 = u._lmBadUpdates || 0;
            u.onmessage({ data: Uint8Array.of(16, 1).buffer });
            const s1 = R.unitState(u), legal = R.unitStepOk(s0, 'world rejected', s1), rejected = (u._lmBadUpdates || 0) === bad0 + 1;
            const tag = nm(s0) + ' -world rejected-> ' + nm(s1);
            if (LC_P0_OPEN.A) check('LC P0-A EXPECTED VIOLATION on this master (HP0 fixes it; then set LC_P0_OPEN.A = false): a rejected world update after the reset grace kills the unit (' + tag + ')',
                rejected && !legal && s1 === R.ST.DEAD_IDLE, tag + ' rejected=' + rejected);
            else check('LC P0-A: a rejected world update after the reset grace changes nothing (' + tag + '), invariants 0, written state ' + nm(u._lmUnitState!),
                rejected && legal && u.active === true && R.checkInvariants() === 0 && u._lmUnitState === s1, tag + ' ' + R.invNames[R.invFirst]);
        }
        /* P0-B (handoff section 3, MB-R33): a game over inflated late, read during an older life,
         * arrives while the current life is in its reset */
        {
            const u = alive();
            u._lmLife = 2;
            op(u, 18);
            const s0 = R.unitState(u);
            u._lm102(62, { life: 1, active: true });
            const s1 = R.unitState(u), legal = R.unitStepOk(s0, 'game over (old life)', s1), tag = nm(s0) + ' -game over (old life)-> ' + nm(s1);
            if (LC_P0_OPEN.B) check('LC P0-B EXPECTED VIOLATION on this master (HP0 fixes it; then set LC_P0_OPEN.B = false): an older life\'s game over kills the resetting life (' + tag + ')',
                !legal && s1 === R.ST.DEAD_IDLE, tag);
            else check('LC P0-B: an older life\'s game over during a reset changes nothing (' + tag + '), invariants 0, written state ' + nm(u._lmUnitState!),
                legal && u.active === true && R.checkInvariants() === 0 && u._lmUnitState === s1, tag + ' ' + R.invNames[R.invFirst]);
        }
        /* 10d. AUTH-1 (owner plan "authoritative lifecycle", step 1: observe only): more of the
         * table's rows on the same units (a server without a cipher: open is ready, as above): a dead
         * unit whose respawn went out drops and reconnects (its hello spawns it; a game over there
         * is its death again), the login popup over a socket that spawned under it (login answer,
         * own cell, login end), a dead unit's popup and its respawn asked for meanwhile. Each step as
         * run() above; the rows of lmMbPlayers.unitTable used by 10c and 10d are printed
         * (lib/lifecycle-cover.js; dead rows: never used, missing: steps no row allows). */
        const own = (u: MbUnitObj): void => {
            const raw = 100 + (u._lmLife || 0), id = u.newID(raw);
            ctx.legendmod!.indexedCells['' + id] = { id, spectator: u.number, _lmGen: u.connectionGeneration, isFood: false, removed: false };
            u._lmOwnAdd(id);
        };
        run('10d a dead unit\'s respawn went out, a drop, the reconnect', (step) => {
            const u = mk();
            step(u, 'connect', () => u.connect()); step(u, 'socket open', () => opened(u)); dead(u);
            step(u, 'respawn', () => u.respawn());
            step(u, 'socket close', () => close(u));
            step(u, 'connect', () => u.connect());
            const s = step(u, 'socket open', () => opened(u));
            const h = step(u, 'hello', () => u._lmSpawn('hello'));
            step(u, 'own cell', () => own(u));
            check('    ... LOBBY on the new socket (' + nm(s) + '), its hello spawns it (' + nm(h) + ')', nm(s) === 'LOBBY' && nm(h) === 'RESPAWN_REQUESTED' && u.nicks === 2, u.nicks);
            const v = mk();
            step(v, 'connect', () => v.connect()); step(v, 'socket open', () => opened(v)); dead(v);
            step(v, 'respawn', () => v.respawn()); step(v, 'socket close', () => close(v)); step(v, 'connect', () => v.connect()); step(v, 'socket open', () => opened(v));
            const g = step(v, 'game over', () => v._lm102(62));
            check('    ... a game over on the new socket before any spawn: DEAD_IDLE (' + nm(g) + ')', nm(g) === 'DEAD_IDLE');
        });
        run('10d the login popup over a socket that spawned under it', (step) => {
            const u = mk();
            step(u, 'connect', () => u.connect()); step(u, 'socket open', () => opened(u));
            step(u, 'hello', () => u._lmPendLogin('facebook'));
            u.accessTokenSent = true;
            const a2 = step(u, 'login answer', () => u._lm102(11));
            const o = step(u, 'own cell', () => own(u));
            step(u, 'login end', () => u._lmLoginEnd(false));
            const v = mk();
            step(v, 'connect', () => v.connect()); step(v, 'socket open', () => opened(v));
            step(v, 'hello', () => v._lmPendLogin('facebook'));
            step(v, 'login answer', () => v._lm102(11));
            const e = step(v, 'login end', () => v._lmLoginEnd(false));
            check('    ... LOGIN_WAIT after its login answer (' + nm(a2) + '), ALIVE at its own cell (' + nm(o) + '), SPAWN_REQUESTED at the popup\'s end (' + nm(e) + ')',
                nm(a2) === 'LOGIN_WAIT' && nm(o) === 'ALIVE' && nm(e) === 'SPAWN_REQUESTED');
        });
        run('10d a dead unit\'s login popup, its respawn asked for meanwhile', (step) => {
            const u = mk();
            step(u, 'connect', () => u.connect()); step(u, 'socket open', () => opened(u)); dead(u);
            step(u, 'hello', () => u._lmPendLogin('facebook'));
            step(u, 'respawn', () => u.respawn());
            const e = step(u, 'login end', () => u._lmLoginEnd(true));
            check('    ... the guest fallback spawns it: RESPAWN_REQUESTED (' + nm(e) + ')', nm(e) === 'RESPAWN_REQUESTED' && u.nicks === 1, u.nicks);
        });
        const cov = rec.report('mbdeath 10c+10d');
        rec.detach();
        console.log('info 10d. AUTH-1 coverage: ' + LCW.summary(cov) + '; 10c / 10d steps: roster status written vs flags ' + roster[0] + ' reads (offline ' + roster[1] + ')');
        check('10d. AUTH-1: no step of 10c / 10d outside lmMbPlayers.unitTable (missing rows: none)', !Object.keys(cov.unit.missing).length, Object.keys(cov.unit.missing).join('; '));
        /* AUTH-3: lmSetMbUnit's takes reads the written state (lmMbStatus(u, true)); each read in 10c / 10d
         * (the focus moves of mk(), the deaths, the drops) equals the one the flags give at that moment */
        check('10d. AUTH-3: lmSetMbUnit\'s takes read the written status ' + cov.liveReads + ' times in 10c / 10d, each the flags\' one', cov.liveReads > 0 && !cov.problems.length, cov.problems.join('; '));
    }
}

/* The Game Over card (opcode 62 -> showSessionStats) when the main player dies while a unit still
 * plays: the mouse goes through it to the unit (its close button stays clickable) and it closes
 * after 3 s; with no unit alive it takes the mouse and stays 12 s as before. The real
 * showSessionStats, lmMbAlive, lmMbUnits and lmMbLiving run on a small fake page. */
{
    const show = block(v4, '        showSessionStats(u) {');
    const mbFns = ['function lmMbAlive(p) {', 'function lmMbUnits(out) {', 'function lmMbLiving() {'].map((s) => block(v4, s));
    const card = (unitAlive: boolean): string => {
        interface CardEl {
            id: string;
            style: Record<string, string>;
            parentNode: CardEl | null;
            isConnected: boolean;
            firstChild?: CardEl;
            innerHTML?: string;
            addEventListener(): void;
            querySelector(): null;
            querySelectorAll(): unknown[];
            remove(): void;
            setAttribute(): void;
            appendChild(ch: CardEl): CardEl;
            removeChild(ch: CardEl): void;
            getContext(): unknown;
        }
        const els: Record<string, CardEl> = {}, timers: number[] = [];
        const mk = (id: string): CardEl => {
            const e: CardEl = {
                id, style: {}, parentNode: null, isConnected: true, addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], remove: noop, setAttribute: noop,
                appendChild(ch) { ch.parentNode = e; return ch; }, removeChild(ch) { ch.parentNode = null; },
                getContext: () => new Proxy({} as Record<string, unknown>, { get: (o, k2) => (typeof k2 === 'string' && k2 in o ? o[k2] : () => ({ addColorStop: noop })), set: (o, k2, v) => { if (typeof k2 === 'string') o[k2] = v; return true; } })
            };
            /* the card's HTML: an element for each id in it, the first is the card */
            Object.defineProperty(e, 'innerHTML', { set(h: string) { (h.match(/id="[^"]+"/g) || []).forEach((m) => { const k2 = m.slice(4, -1); els[k2] = mk(k2); }); e.firstChild = els['lm-gameover-modal']; } });
            return e;
        };
        const c: Record<string, unknown> = {
            document: { getElementById: (k2: string) => els[k2] || null, createElement: () => mk(''), head: mk('head'), body: mk('body') }, navigator: {},
            Date, Math, JSON, Object, Array, Number, String, parseInt, Proxy, console,
            setTimeout: (_f: () => void, ms: number) => { timers.push(ms); return timers.length; }, clearTimeout: noop,
            defaultmapsettings: { massFormat: 2 }, lmThemeEffective: () => ({}), _lmTH: (k2: string) => k2, lmT: (k2: string) => k2, lmKillerShown: () => null, _lmPersonalBests: () => ({}),
            $: () => ({ val: () => '', text: () => '', stop() { return this; }, show() { return this; } }), lmMbPlayers: { ordered: [], isCurrent: () => false },
            application: { escapeHTML: (s: string) => s }, LMEvents: { _has: () => false }
        };
        c.window = c;
        vm.createContext(c);
        vm.runInContext(mbFns.join('\n') + '\nvar _lmMbList = [];\nwindow.legendmod = { play: false, ' + show + ' };', c);
        c.spects = [{ player: true, active: unitAlive }];
        (c.legendmod as { showSessionStats(u: { finalMass: number }): void }).showSessionStats({ finalMass: 500 });
        const m = els['lm-gameover-modal'], x = els['lm-go-close'];
        return [m && m.style.pointerEvents, x && x.style.pointerEvents, timers[timers.length - 1]].join();
    };
    check('Game Over card found (showSessionStats, lmMbLiving)', !!show && mbFns.every(Boolean));
    if (show && mbFns.every(Boolean)) {
        const live = card(true), dead = card(false);
        check('main player dead, a unit still plays: the Game Over card lets the mouse through (close button clickable) and closes after 3 s', live === 'none,auto,3000', live);
        check('    ... no unit alive: it takes the mouse and stays 12 s as before', dead === ',,12000', dead);
    }
}

{
    /* #109 EL dead-pending reservation expires after 25s grace without affecting living pending waits */
    const s25 = MB.scene({ players: 3 });
    let clk25 = 5000000;
    s25.ctx.Date = { now: () => clk25 };
    MB.populate(s25); s25.step(2);
    const c25 = s25.ctx as unknown as MbSceneCtx;
    const u2 = c25.spects.find((x): x is MbUnitObj => !!x && x.slotId === 2)!;
    const u3 = c25.spects.find((x): x is MbUnitObj => !!x && x.slotId === 3)!;
    s25.kill(2); s25.step(1);
    u2._lmServerType = 'expandingland';
    u2.mapOffsetFixed = true;
    u2._lmWantFocusAt = clk25 - 24999;
    u2._lmFocusOnSpawn = true;
    const beforeExp = (c25.lmMbPendingUnit() as unknown) === u2 && c25.lmMbAutoFocusOk(u3) === false;
    /* new explicit timestamp refresh keeps pending reservation */
    u2._lmWantFocusAt = clk25 - 100;
    const refreshed = (c25.lmMbPendingUnit() as unknown) === u2;
    u2._lmWantFocusAt = clk25 - 25000;
    const afterExp = c25.lmMbPendingUnit() === null && c25.lmMbAutoFocusOk(u3) === true;
    /* Living pending orientation case remains unaffected even after 25s */
    u2.active = true; u2._lmFocusOnSpawn = false; u2._lmFocusWait = 1;
    const livingUnexpired = (c25.lmMbPendingUnit() as unknown) === u2;
    /* Late background spawn with expired dead choice keeps focus on u3 */
    u2.active = false; u2._lmFocusOnSpawn = true; u2._lmFocusWait = 0; u2._lmWantFocusAt = clk25 - 25000;
    c25.lmSetMbUnit(u3.number);
    s25.step(1);
    check('#109 EL dead-pending reservation honors 25s expiry (24999/25000ms), refresh, living wait, and leaves focus on survivor',
        beforeExp && refreshed && afterExp && livingUnexpired && c25.multiboxPlayerEnabled === u3.number,
        [beforeExp, refreshed, afterExp, livingUnexpired, c25.multiboxPlayerEnabled === u3.number].join());
}
{
    const e = LCW.end();
    check('LC end: every scenario of ' + e.contexts + ' contexts ends with 0 illegal unit steps and 0 drift (lmMbPlayers.unitTo enforcing)', e.contexts > 0 && !e.illegal && !e.drift, e.illegal + ' illegal, ' + e.drift + ' drift, last ' + e.last);
}
console.log(failed ? failed + ' failed' : 'all multibox death checks passed');
process.exit(failed ? 1 : 0);
