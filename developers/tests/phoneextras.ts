/* Phone extras brought back (LMmobile/LMmobile.js), with the real code in a vm:
 *   - gear panel prefs: Short vibration on Split / Feed (tapHaptic), Free spectate button and
 *     Joystick opacity (20-100 %) are read from lm-mobile-prefs again with their old defaults; the
 *     Dead zone stays removed (a saved value is skipped, always 8 px)
 *   - the Free spectate button: from the follow camera and from Expanding Land World Spectate it
 *     switches to free spectate (real sendSpectate / sendFreeSpectate / _lmSpecFree of ogario.v4.js;
 *     from World Spectate a plain Q went to the follow camera), a second tap ends it
 *   - the replay rewind / forward buttons seek Replay Studio 250 packets back / on (real
 *     lmReplaySeek), only while a replay plays
 * node developers/tests/phoneextras.js   (LM_ROOT=<other checkout> runs it on another version) */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import vm = require('vm');
import path = require('path');
import mbaction = require('./lib/mbaction');
import testHelpers = require('./lib/test-helpers');

const { readSource: _lmReadSource } = sourcePaths;
const root = process.env.LM_ROOT || path.join(__dirname, '..', '..');
const mob = fs.readFileSync(path.join(root, 'LMmobile', 'LMmobile.js'), 'utf8').replace(/\r\n/g, '\n');
/* the multibox switcher LMmobile.js loads and installs */
const mobMb = fs.readFileSync(path.join(root, 'LMmobile', 'LMmobile-mb.js'), 'utf8').replace(/\r\n/g, '\n');
const main = _lmReadSource('ogario/ogario.v4.js');
let fail = 0;
const check = (n: string, c: unknown, info?: unknown): void => {
    console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : '  [' + String(info) + ']'));
    if (!c) fail++;
};
const cutIn = (src: string, a: string, b: string, name: string): string => {
    const i = src.indexOf(a), j = src.indexOf(b, i + a.length);
    if (i < 0 || j < 0) throw new Error('not found in ' + name + ': ' + a);
    return src.slice(i, j);
};
/* a function or object-literal method: from `head` to its closing brace (braces outside comments / strings) */
const { codeBlock: body } = testHelpers;

interface MobPrefs {
    tapHaptic: boolean;
    freeSpecBtn: boolean;
    jsOpacity: number;
    jsSize?: number;
    mbMode: string;
    btnOpacity?: number;
    btnScale?: number;
    joystickDeadZone?: unknown;
    mbVisibility?: unknown;
}
interface SpecStub {
    play: boolean;
    isFreeSpectate: boolean;
    isSpectateEnabled: boolean;
    _isWorldSpectating: boolean;
    isLegendWorld: boolean;
    serverType: string;
    _lmSpecLb?: number | null;
}
interface BtnStub {
    h: Record<string, (e: { preventDefault(): void; stopPropagation(): void }) => void>;
    addEventListener(t: string, f: (e: { preventDefault(): void; stopPropagation(): void }) => void): void;
}
interface PrefCtx extends vm.Context {
    window: PrefCtx;
    prefs: MobPrefs;
    jO: { style: { width: string; height: string; opacity: string } };
    jI: { style: { width: string; height: string; opacity: string } };
    _sent: number[];
    freeSpecToggle(L: SpecStub): void;
    feedDeath(e: { slot: number; role: string; active: boolean; scope: string }): void;
    feedStop(): void;
    legendmod: { multiBoxPlayerExists: boolean };
    LMReplayStudio: { isDriving(): boolean; command(c: string, a: number): boolean };
    toastr: { info(): void };
    lmT: (k: string) => string;
    bRwd: BtnStub;
    bFwd: BtnStub;
    replayBarShown(): boolean;
    localStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void };
}

const store = new Map<string, string>();
const ctx = {
    console, JSON, Math, Object, Number, isFinite,
    setTimeout(f: () => void) { f(); },
    localStorage: { getItem: (k: string) => (store.has(k) ? store.get(k)! : null), setItem: (k: string, v: string) => { store.set(k, String(v)); } }
} as unknown as PrefCtx;
ctx.window = ctx;
vm.createContext(ctx);
/* lmSetFreeSpectate (lib-guard.js), the writer of isFreeSpectate that the spectate methods call */
vm.runInContext(sourcePaths.readStateTable(), ctx);

// ── prefs
vm.runInContext(cutIn(mob, "var PREF_KEY = 'lm-mobile-prefs';", '        function savePrefs', 'LMmobile.js'), ctx);
const P = (): MobPrefs => vm.runInContext('prefs', ctx) as MobPrefs;
check('defaults: tap vibration off, Free spectate button off, joystick opacity 100 %, no dead zone pref',
    P().tapHaptic === false && P().freeSpecBtn === false && P().jsOpacity === 1 && !('joystickDeadZone' in P()) && !('mbVisibility' in P()) && P().mbMode === 'auto', JSON.stringify(P()));
store.set('lm-mobile-prefs', JSON.stringify({ tapHaptic: true, freeSpecBtn: 1, jsOpacity: '0.45', joystickDeadZone: 30, mbButton: true }));
vm.runInContext('readPrefs()', ctx);
check('saved values are read again (tapHaptic, freeSpecBtn, jsOpacity 0.45); legacy mbButton ignored; a saved dead zone is skipped',
    P().tapHaptic === true && P().freeSpecBtn === true && P().jsOpacity === 0.45 && !('mbVisibility' in P()) && !('joystickDeadZone' in P()), JSON.stringify(P()));
store.set('lm-mobile-prefs', JSON.stringify({ jsOpacity: 0.05, mbButton: false, mbVisibility: 'hidden', mbMode: 'hold' }));
vm.runInContext('readPrefs()', ctx);
check('joystick opacity kept within slider (20 %); legacy mbVisibility/mbButton ignored; mbMode preserved',
    P().jsOpacity === 0.2 && P().tapHaptic === false && !('mbVisibility' in P()) && P().mbMode === 'hold', JSON.stringify(P()));
store.set('lm-mobile-prefs', JSON.stringify({ mbButton: false, mbVisibility: 'always', mbMode: 'instant' }));
vm.runInContext('readPrefs()', ctx);
check('mbMode updated cleanly without restoring removed mbVisibility', !('mbVisibility' in P()) && P().mbMode === 'instant', JSON.stringify(P()));
check('the joystick always ignores the first 8 px (no slider)', /if \(rawD < 8\)\s+return\b/.test(mob) && mob.indexOf('id="lm-dz"') < 0);
check('Split and Feed vibrate 10 ms with the option on', (mob.match(/if \(prefs\.tapHaptic\)\s+vibrate\(10\);/g) || []).length === 2);

// ── joystick opacity
vm.runInContext(body(mob, 'function joystickLook() {')!, ctx);
ctx.jO = { style: { width: '', height: '', opacity: '' } }; ctx.jI = { style: { width: '', height: '', opacity: '' } };
vm.runInContext('prefs.jsSize = 1; prefs.jsOpacity = 0.5; joystickLook()', ctx);
check('Joystick opacity 50 %: ring and knob drawn at 0.5', ctx.jO.style.opacity === '0.5' && ctx.jI.style.opacity === '0.5', ctx.jO.style.opacity);
vm.runInContext('prefs.jsOpacity = 1; joystickLook()', ctx);
check('at 100 % the stylesheet opacity, as before', ctx.jO.style.opacity === '' && ctx.jI.style.opacity === '');

// ── Free spectate button with the real spectate code
vm.runInContext(body(mob, 'function freeSpecToggle(L) {')!, ctx);
const lmBlock = ['sendSpectate() {', 'sendFreeSpectate() {', '_lmSpecFree() {'].map((h) => {
    const b = body(main, '\n        ' + h);
    if (!b) throw new Error('missing ' + h);
    return b.trim();
}).join(',\n');
const mkLM = (st: Partial<SpecStub>): SpecStub => {
    ctx._sent = [];
    vm.runInContext('var lmMultiboxControlledPlayer = function () { return 1; }; var _L = {' + lmBlock + ', sendAction: function (o) { _sent.push(o); } };', ctx);
    return Object.assign(vm.runInContext('_L', ctx) as SpecStub, { play: false, isFreeSpectate: false, isSpectateEnabled: false, _isWorldSpectating: false, isLegendWorld: false, serverType: 'agario' }, st);
};
let L = mkLM({ isSpectateEnabled: true });
ctx.freeSpecToggle(L);
check('follow camera: a tap starts free spectate (opcode 18)', L.isFreeSpectate === true && ctx._sent.join() === '18', ctx._sent.join());
ctx.freeSpecToggle(L);
check('a second tap ends it', L.isFreeSpectate === false && ctx._sent.join() === '18,18', ctx._sent.join());
L = mkLM({ isLegendWorld: true, _isWorldSpectating: true, serverType: 'legendworld' });
ctx.freeSpecToggle(L);
check('Expanding Land World Spectate: Spectate then free spectate (was: the follow camera only)',
    L.isFreeSpectate === true && L._isWorldSpectating === false && ctx._sent.join() === '1,18', ctx._sent.join() + ' free=' + L.isFreeSpectate);
L = mkLM({ isFreeSpectate: true, _lmSpecLb: 3 });
ctx.freeSpecToggle(L);
check('in free spectate a tap ends it and its follow', L.isFreeSpectate === false && L._lmSpecLb === null && ctx._sent.join() === '18');
L = mkLM({});
ctx.freeSpecToggle(L);
check('not spectating (menu): the plain toggle, as the menu button', L.isFreeSpectate === true && ctx._sent.join() === '18');

// ── replay rewind / forward
vm.runInContext(cutIn(main, 'function lmReplayActive() {', 'window.lmReplayTogglePause = lmReplayTogglePause;', 'ogario.v4.js'), ctx);
const cmds: string[] = [];
const driving = true;
ctx.LMReplayStudio = { isDriving: () => driving, command: (c: string, a: number) => { cmds.push(c + ' ' + a); return true; } };
ctx.toastr = { info() { } }; ctx.lmT = (k: string) => k;
const mkBtn = (): BtnStub => { const h: BtnStub['h'] = {}; return { h, addEventListener: (t: string, f: (e: { preventDefault(): void; stopPropagation(): void }) => void) => { h[t] = f; } }; };
ctx.bRwd = mkBtn(); ctx.bFwd = mkBtn();
let shown = true;
ctx.replayBarShown = () => shown;
vm.runInContext(body(mob, '[[bRwd, -250], [bFwd, 250]].forEach(function (r) {') + ');', ctx);
const ev = { preventDefault() { }, stopPropagation() { } };
ctx.bRwd.h.touchstart(ev); ctx.bFwd.h.touchstart(ev);
check('rewind / forward seek Replay Studio 250 packets back / on', cmds.join() === 'seek -250,seek 250', cmds.join());
shown = false;
ctx.bRwd.h.touchstart(ev);
check('no seek without a replay playing', cmds.length === 2);
const sync = body(mob, 'function syncAiPause() {');
check('the buttons show only while the replay bar shows', !!sync && /bRwd\.style\.display = rd;\s+bFwd\.style\.display = rd;/.test(sync));

// ── held Feed and a death
let stops = 0;
ctx.feedStop = () => { stops++; };
vm.runInContext(body(mob, 'function feedDeath(')!, ctx);
check('the held Feed listens to the deaths of all players (playerDied), not the main-only death',
    /\('playerDied', feedDeath\)/.test(mob) && !/\('death', feedDeath\)/.test(mob));
ctx.legendmod = { multiBoxPlayerExists: true };
ctx.feedDeath({ slot: 1, role: 'main', active: false, scope: 'all' });
check('game over (scope all) with a dead unit still connected: the held Feed stops', stops === 1, stops);
ctx.feedDeath({ slot: 1, role: 'main', active: false, scope: 'unit' });
check('main player died while you steer a living unit: the held Feed goes on', stops === 1, stops);
ctx.feedDeath({ slot: 3, role: 'unit', active: true, scope: 'unit' });
check('the unit you control (P3) dies, the main player still plays: the held Feed stops', stops === 2, stops);
ctx.feedDeath({ slot: 1, role: 'main', active: true, scope: 'unit' });
check('the main player you control dies, a unit still plays: the held Feed stops', stops === 3, stops);
ctx.feedDeath({ slot: 2, role: 'unit', active: false, scope: 'unit' });
check('a background unit dies: the held Feed goes on', stops === 3, stops);
ctx.legendmod = { multiBoxPlayerExists: false };
ctx.feedDeath({ slot: 1, role: 'main', active: true, scope: 'all' });
check('no multibox: a death stops it as before', stops === 4, stops);

// ── held Feed and a multibox switch
{
    let fnow = 0;
    let frames: Array<(t: number) => void> = [];
    interface FeedUnit {
        play?: boolean;
        _connectSeq?: number;
        number?: number;
        player?: boolean;
        active?: boolean;
        connectionGeneration?: number;
        playerCellIDs?: number[];
        socket: { readyState: number; OPEN: number };
        isSocketOpen(): boolean;
        sendEject(): void;
    }
    interface FeedCtx extends vm.Context {
        window: FeedCtx;
        requestAnimationFrame(f: (t: number) => void): number;
        cancelAnimationFrame(): void;
        setInterval(): number;
        clearInterval(): void;
        lmSetMbUnit(u: number): void;
        legendmod: FeedUnit;
        spects: FeedUnit[];
        application: { _lmLifeStartAt: number; macroFeedActive: boolean; macroFeed(on: boolean): void; _lmLifeInputEnd(lost?: boolean): void };
        _lmMobileFeedHeld(): boolean;
    }
    const fctx = { Math, Number, performance: { now: () => fnow }, defaultmapsettings: { macroFeeding: 10 }, spects: [] as FeedUnit[] } as unknown as FeedCtx;
    fctx.window = fctx;
    fctx.requestAnimationFrame = (f: (t: number) => void) => { frames.push(f); return frames.length; };
    fctx.cancelAnimationFrame = () => { frames = []; };
    fctx.setInterval = () => 1; fctx.clearInterval = () => { };
    vm.createContext(fctx);
    const mainLf = main.replace(/\r\n/g, '\n');
    const ca = mainLf.indexOf('\n        act(m, bound) {'), cb = mainLf.indexOf('\n        specialOn() {', ca);
    const parts = ['function getActiveSpect(', 'function lmActiveUnit(', '        feed(bound) {', '        _lmFeedTick(bind, mode) {', '        macroFeed(on) {', '        _lmLifeInputEnd(', '        _lmFocusInputEnd() {'].map((h) => body(mainLf, h));
    const sw = ['function lmMbAlive(', 'function lmMbUnitValid(', 'function lmMbStatus(', 'function lmMbSlotOf(', 'function lmSetMbUnit('].map((h) => body(mainLf, h));
    const fs2 = [body(mob, 'function feedStart() {'), body(mob, 'function feedStop() {')];
    if (ca < 0 || cb < 0 || parts.concat(sw, fs2).some((p) => !p)) check('feed code found', false);
    else {
        vm.runInContext(parts[0]! + '\n' + parts[1]! + '\n' + sw.join('\n') + '\nvar lmMbPlayers = window.lmMbPlayers = { activeSlot: 1, focusSeq: 0, bySource: new Map(), isCurrent: function () { return false; } };\n' +
            'function lmMbFallbackUnit() { return 0; }\nwindow.LMEvents = { _has: function () { return false; } };\n' +
            'window.core = {' + mainLf.slice(ca, cb) + '\n};\nvar application = window.application = {\n' + parts.slice(2).join(',\n') + '\n};\n' +
            'var feedIv = null, feedMacroOn = false;\nfunction feedWatch() { }\nfunction emitKey() { }\n' + fs2.join('\n') + '\nwindow._lmMobileFeedHeld = function () { return feedMacroOn; };\nwindow._lmMobileFeedStop = feedStop;\n' +
            'var ogario = {};\nfunction resetonkeydown() { }\nfunction $() { return { hide: function () { } }; }', fctx);
        const swap = (u: number) => fctx.lmSetMbUnit(u);
        const sent: string[] = [];
        const p = (name: string, o: Partial<FeedUnit>): FeedUnit => Object.assign({ socket: { readyState: 1, OPEN: 1 }, isSocketOpen() { return true; }, sendEject() { sent.push(name); } }, o);
        fctx.legendmod = p('main', { play: true, _connectSeq: 1 });
        fctx.spects.push(p('unit', { number: 2, player: true, active: true, connectionGeneration: 1, playerCellIDs: [1] }));
        fctx.application._lmLifeStartAt = 1;
        const frame = (t: number) => { while (fnow < t) { fnow += 16; const f = frames; frames = []; f.forEach((cb2) => cb2(fnow)); } };
        const n = (who: string) => sent.filter((s) => s === who).length;
        vm.runInContext('feedStart()', fctx); frame(100);
        const m00 = n('main');
        swap(2); frame(300);
        check('phone Feed held across a switch: it ends at the switch (the button let go), the player switched to is not fed', m00 >= 5 && n('main') === m00 && n('unit') === 0 &&
            !fctx._lmMobileFeedHeld() && !fctx.application.macroFeedActive, n('main') + '/' + n('unit'));
        vm.runInContext('feedStop()', fctx); sent.length = 0; frame(500);
        check('phone Feed let go: no more feeding', sent.length === 0 && !fctx.application.macroFeedActive, sent.length);
        vm.runInContext('feedStart()', fctx); frame(600);
        check('    ... pressed again: it feeds the unit now controlled', n('unit') >= 5 && n('main') === 0, n('main') + '/' + n('unit'));
        vm.runInContext('feedStop()', fctx); sent.length = 0;
        swap(0);
        fctx.application.macroFeed(true); frame(700);
        swap(2); frame(900);
        check('held E (no phone button) across the same switch: the unit is not fed', n('main') >= 5 && n('unit') === 0 && !fctx.application.macroFeedActive, n('main') + '/' + n('unit'));
        sent.length = 0;
        vm.runInContext('feedStart()', fctx); frame(1100);
        const gone = fctx.spects.pop()!;
        const m0 = n('main'), u0 = n('unit'); frame(1400);
        check('phone Feed held on a unit that leaves, its number still selected: nothing fed, P1 not in its place, still held', u0 >= 5 && n('main') === m0 && n('unit') === u0 && fctx.application.macroFeedActive, n('main') - m0);
        swap(0); frame(1700);
        check('    ... the focus on P1 again (a switch): the held Feed ends, P1 is not fed (it fed P1 before)', n('main') === m0 && !fctx._lmMobileFeedHeld() && !fctx.application.macroFeedActive, n('main') - m0);
        fctx.spects.push(gone);
        swap(2); vm.runInContext('feedStart()', fctx); frame(1800);
        fctx.application._lmLifeInputEnd();
        check('_lmLifeInputEnd() (a death): the phone Feed is left to its own death listener', fctx._lmMobileFeedHeld() && fctx.application.macroFeedActive);
        fctx.application._lmLifeInputEnd(true); swap(0);
        const m1 = n('main'); frame(2000);
        check('_lmLifeInputEnd(true) (the unit you control lost its socket / was removed): the phone Feed ends, P1 the focus went to is not fed',
            !fctx._lmMobileFeedHeld() && !fctx.application.macroFeedActive && n('main') === m1, n('main') - m1);
    }
    if (fs2.every(Boolean)) {
        const nctx: { timers: number; keys: number; setInterval?: () => number; clearInterval?: () => void; document?: { dispatchEvent(): void } } = { timers: 0, keys: 0 };
        nctx.setInterval = () => { nctx.timers++; return 1; }; nctx.clearInterval = () => { };
        nctx.document = { dispatchEvent() { nctx.keys++; } };
        vm.createContext(nctx);
        vm.runInContext('var application = {}, feedMacroOn = false;\nfunction feedWatch() { }\nfunction emitKey() { document.dispatchEvent(); }\n' + fs2.join('\n') + '\nfeedStart(); feedStop();', nctx);
        check('phone Feed without macroFeed: no 50 ms key loop, no key events', nctx.timers === 0 && nctx.keys === 0, nctx.timers + '/' + nctx.keys);
    }
}

// ── multibox switcher & selector (#79)
{
    /* LMmobile.js's checked casts, slot model, viewport helpers and host (mbHost, mbMod, mbInstall), then
     * LMmobile-mb.js (the switcher), installed through that host as boot installs it */
    const mbSrc = cutIn(mob, '    function mmNeed(', '    /* Touch-only devices', 'LMmobile.js') + '\n' +
        cutIn(mob, '        function mbRegistry() {', '        /* optional team ping', 'LMmobile.js');
    const evHandlers: Record<string, Array<(d: unknown) => void>> = Object.create(null);
    const winListeners: Record<string, Array<(e: Record<string, unknown>) => void>> = Object.create(null);
    const vvListeners: Record<string, Array<(e: Record<string, unknown>) => void>> = Object.create(null);
    interface RectBox { left: number; top: number; right: number; bottom: number; width: number; height: number }
    interface ClassListStub {
        add(...cs: string[]): void;
        remove(...cs: string[]): void;
        toggle(c: string, force?: boolean): void;
        contains(c: string): boolean;
    }
    interface StyleStub {
        _props: Record<string, string>;
        _left: string;
        _top: string;
        _right: string;
        _bottom: string;
        _width: string;
        _height: string;
        left: string;
        top: string;
        width: string;
        height: string;
        display?: string;
        visibility?: string;
        position?: string;
        opacity?: string;
        pointerEvents?: string;
        gridTemplateColumns?: string;
        setProperty(k: string, v: string): void;
        getPropertyValue(k: string): string;
        removeProperty(k: string): void;
    }
    interface ElStub {
        tagName: string;
        id: string;
        className: string;
        textContent: string;
        hidden: boolean;
        disabled: boolean;
        children: ElStub[];
        parentNode: ElStub | null;
        readonly parentElement: ElStub | null;
        dataset: Record<string, string>;
        attributes: Record<string, string>;
        classList: ClassListStub;
        _listeners: Record<string, Array<(e: Record<string, unknown>) => void>>;
        _rect: RectBox;
        _computedStyle: Record<string, string> | null;
        style: StyleStub;
        setAttribute(k: string, v: string): void;
        getAttribute(k: string): string | undefined;
        removeAttribute(k: string): void;
        appendChild(c: ElStub): ElStub;
        contains(target: ElStub): boolean;
        addEventListener(type: string, fn: (e: Record<string, unknown>) => void): void;
        removeEventListener(type: string, fn: (e: Record<string, unknown>) => void): void;
        readonly offsetWidth: number;
        readonly offsetHeight: number;
        getBoundingClientRect(): RectBox;
        getClientRects(): RectBox[];
        focus(): void;
    }
    interface SlotUnit {
        number: number | undefined;
        player: boolean;
        alive: boolean;
        socket: { readyState: number };
        _connectSeq: number;
        slotEpoch: number;
        _lmLife: number;
        slotId: number;
        pending: boolean;
        _lmRemoved?: boolean;
    }
    interface MbApi {
        bMb(): ElStub;
        bMbManage(): ElStub;
        mbFace(): ElStub;
        mbPanel(): ElStub | null;
        syncMbIndicator(): void;
        syncMbManageBtn(): void;
        mbPlaceTrigger(): void;
        mbPlayerNo(): number;
        mbAttachedCount(): number;
        mbCancel(): void;
        mbElVisible(el: ElStub): boolean;
        mbTriggerVisible(): boolean;
        mbManageAction(): void;
        mbGameplayContext(): boolean;
        mbOpenSelector(sess: unknown): boolean;
        mbSession(): unknown;
        mbOverlaps(a: RectBox, b: RectBox, pad?: number): boolean;
        mbPickerGeometryValid(): boolean;
    }
    interface MbCtx extends vm.Context {
        window: MbCtx;
        _menu?: boolean;
        _replay?: boolean;
        _manageBtn: ElStub | null;
        _extraControls?: Record<string, ElStub> | null;
        _now: number;
        _nextT: number;
        _timers: Map<number, { fn: () => void; at: number }>;
        _rafs: Array<() => void>;
        _focusedEl: ElStub | null;
        lmMbSlotColor: unknown;
        lmMbStatus: (p: SlotUnit | null | undefined) => string;
        lmMbPendingUnit: () => SlotUnit | null;
        lmMbUnitValid: (p: SlotUnit | null | undefined) => boolean;
        LMEvents: { on(t: string, fn: (d: unknown) => void): void; off(t: string, fn: (d: unknown) => void): void; emit(t: string, d?: unknown): void };
        LMPractice: { on: boolean };
        application: {
            multiboxSwapped: string[];
            mbSelectAdjacent(dir: number): void;
            mbSelectPlayer(slot: number): void;
            multiboxswap(): void;
            displayStats(): void;
            mbEnable(): void;
        };
        prefs: { mbMode: string; btnOpacity: number; btnScale: number; tapHaptic: boolean };
        joyZone: { l: number; t: number; r: number; b: number } | null;
        jId?: number | null;
        org?: { x: number; y: number };
        JR: number;
        bSplit: ElStub;
        bDbl: ElStub;
        b16: ElStub;
        bFeed: ElStub;
        bEd: ElStub;
        bCfg: ElStub;
        drawer: ElStub;
        drawerInsert: (el: ElStub) => ElStub;
        sp: { querySelector(): ElStub | null; classList?: ClassListStub };
        mk?: (tag: string) => ElStub;
        getComputedStyle?: (el: ElStub) => Record<string, unknown>;
        mbStopT: number | null;
        _mbStopClearCalls: number;
        layoutRefresh?: (() => void) | undefined;
        connection: SlotUnit | null;
        spects: Array<SlotUnit | Record<string, unknown>>;
        multiboxPlayerEnabled: number | null;
        legendmod: SlotUnit | { multiBoxPlayerExists: boolean };
        lmMbPlayers: {
            activeSlot: number;
            bySource: Map<number, SlotUnit>;
            get(s: number): SlotUnit | null;
            entries(): Array<[number, SlotUnit]>;
            pending(): SlotUnit | null;
        } | null;
        innerWidth: number;
        innerHeight: number;
        _fireWin(type: string, ev?: Record<string, unknown>): void;
        visualViewport: { offsetLeft: number; offsetTop: number; width: number; height: number; addEventListener(type: string, fn: (e: Record<string, unknown>) => void): void; _fire(type: string, ev?: Record<string, unknown>): void };
        document: {
            body: ElStub;
            documentElement: ElStub;
            hidden?: boolean;
            createElement(tag: string): ElStub;
            getElementById(id: string): ElStub | null;
            addEventListener(type: string, fn: (e: Record<string, unknown>) => void): void;
            removeEventListener(type: string, fn: (e: Record<string, unknown>) => void): void;
            _fire(type: string, ev?: Record<string, unknown>): void;
        };
        setTimeout: (fn: () => void, ms?: number) => number;
        clearTimeout: (id: number) => void;
        requestAnimationFrame: (fn: () => void) => number;
        HTMLElement: unknown;
        _mb: MbApi;
    }

    const mctx = {
        Math, Number, String, Boolean, Array, Object, Set, Map, RegExp, parseFloat, parseInt, isNaN, isFinite,
        console,
        Element: Object,
        Node: Object,
        mmNeed<T>(v: T | null | undefined): T { if (v == null) throw new TypeError('need'); return v; },
        mmAsType<T>(node: unknown, type: (abstract new (...args: never[]) => T) | undefined): T | null { return typeof type === 'function' && node instanceof type ? node : null; },
        navigator: { vibrate() { } },
        lmMbSlotColor: null,
        lmMbStatus: null,
        lmMbPendingUnit: null,
        lmMbUnitValid: null,
        LMEvents: {
            on(t: string, fn: (d: unknown) => void) { (evHandlers[t] = evHandlers[t] || []).push(fn); },
            off(t: string, fn: (d: unknown) => void) { if (evHandlers[t]) evHandlers[t] = evHandlers[t].filter((f) => f !== fn); },
            emit(t: string, d?: unknown) { (evHandlers[t] || []).forEach((fn) => fn(d)); }
        },
        LMPractice: { on: false },
        application: {
            multiboxSwapped: [] as string[],
            mbSelectAdjacent(dir: number) { this.multiboxSwapped.push('adj:' + dir); },
            mbSelectPlayer(slot: number) { this.multiboxSwapped.push('slot:' + slot); },
            multiboxswap() { this.multiboxSwapped.push('swap'); },
            displayStats() { },
            mbEnable() { this.multiboxSwapped.push('enable'); }
        },
        prefs: { mbMode: 'auto', btnOpacity: 0.72, btnScale: 1, tapHaptic: false },
        T(k: string) { return k; },
        tById(list: Array<{ identifier: number }> | undefined, id: number) {
            for (let i = 0; i < (list ? list.length : 0); i++) if (list![i].identifier === id) return list![i];
            return null;
        },
        isMenuVisible() { return !!mctx._menu; },
        replayBarShown() { return !!mctx._replay; },
        chatOn: false,
        leftOpacity() { return '0.55'; },
        _fadeTimer: null,
        rootL: { style: { opacity: '1' } },
        swStart: null,
        swFiredAt: 0,
        JR: 48,
        joyZone: null,
        bSplit: null,
        bDbl: null,
        b16: null,
        bFeed: null,
        bEd: null,
        sp: { querySelector() { return mctx._manageBtn || null; } },
        _now: 1000,
        _nextT: 1,
        _timers: new Map<number, { fn: () => void; at: number }>(),
        _rafs: [] as Array<() => void>,
        mbStopT: null,
        _mbStopClearCalls: 0,
        mbStopClear() { mctx.mbStopT = null; mctx._mbStopClearCalls++; },
        mbClearAim() { },
        mbRebaseHeldAim() { },
        ctlHome() { },
        _lmMobileHost: {
            onChanged: { emit() { } },
            controls() {
                return Object.assign({
                    split: mctx.bSplit,
                    feed: mctx.bFeed,
                    x4: mctx.bDbl,
                    x16: mctx.b16,
                    multibox: mctx._mb ? mctx._mb.bMb() : null
                }, mctx._extraControls || {});
            },
            openEditor() { },
            isOpen() { return false; }
        },
        vibrate() { },
        innerWidth: 844,
        innerHeight: 390,
        addEventListener(type: string, fn: (e: Record<string, unknown>) => void) { (winListeners[type] = winListeners[type] || []).push(fn); },
        _fireWin(type: string, ev?: Record<string, unknown>) {
            const e = Object.assign({ type }, ev || {});
            for (const fn of (winListeners[type] || [])) fn(e);
        },
        visualViewport: {
            offsetLeft: 0, offsetTop: 0, width: 844, height: 390,
            addEventListener(type: string, fn: (e: Record<string, unknown>) => void) { (vvListeners[type] = vvListeners[type] || []).push(fn); },
            _fire(type: string, ev?: Record<string, unknown>) {
                const e = Object.assign({ type }, ev || {});
                for (const fn of (vvListeners[type] || [])) fn(e);
            }
        }
    } as unknown as MbCtx;
    mctx.window = mctx;
    mctx.Date = { now: () => mctx._now } as unknown as DateConstructor;
    mctx.performance = { now: () => mctx._now };
    mctx.setTimeout = (fn: () => void, ms?: number) => {
        const id = mctx._nextT++;
        mctx._timers.set(id, { fn, at: mctx._now + (ms || 0) });
        return id;
    };
    mctx.clearTimeout = (id: number) => { mctx._timers.delete(id); };
    mctx.requestAnimationFrame = (fn: () => void) => { mctx._rafs.push(fn); return mctx._rafs.length; };
    const tick = (ms: number): void => {
        mctx._now += ms;
        let fired = true;
        while (fired) {
            fired = false;
            for (const [id, t] of [...mctx._timers.entries()]) {
                if (t.at <= mctx._now) { mctx._timers.delete(id); t.fn(); fired = true; }
            }
        }
        while (mctx._rafs.length) mctx._rafs.shift()!();
    };
    const makeStyle = (el: ElStub): StyleStub => ({
        _props: Object.create(null) as Record<string, string>,
        setProperty(k: string, v: string) { this._props[k] = String(v); },
        getPropertyValue(k: string) { return this._props[k] || ''; },
        removeProperty(k: string) { delete this._props[k]; },
        _left: '', _top: '', _right: '', _bottom: '', _width: '', _height: '',
        get left() { return this._left; },
        set left(v: string) { this._left = String(v); el._rect.left = parseFloat(v) || 0; el._rect.right = el._rect.left + el._rect.width; },
        get top() { return this._top; },
        set top(v: string) { this._top = String(v); el._rect.top = parseFloat(v) || 0; el._rect.bottom = el._rect.top + el._rect.height; },
        get width() { return this._width; },
        set width(v: string) { this._width = String(v); el._rect.width = parseFloat(v) || 0; el._rect.right = el._rect.left + el._rect.width; },
        get height() { return this._height; },
        set height(v: string) { this._height = String(v); el._rect.height = parseFloat(v) || 0; el._rect.bottom = el._rect.top + el._rect.height; }
    });
    const makeClassList = (): ClassListStub => {
        const s = new Set<string>();
        return {
            add(...cs: string[]) { cs.forEach((c) => c && s.add(c)); },
            remove(...cs: string[]) { cs.forEach((c) => s.delete(c)); },
            toggle(c: string, force?: boolean) { if (force === undefined ? !s.has(c) : !!force) s.add(c); else s.delete(c); },
            contains(c: string) { return s.has(c); }
        };
    };
    const makeEl = (tag: string, rect?: Partial<RectBox>): ElStub => {
        const el: ElStub = {
            tagName: String(tag || 'div').toUpperCase(),
            id: '',
            className: '',
            textContent: '',
            hidden: false,
            disabled: false,
            children: [],
            parentNode: null,
            dataset: {},
            attributes: Object.create(null) as Record<string, string>,
            classList: makeClassList(),
            _listeners: Object.create(null) as Record<string, Array<(e: Record<string, unknown>) => void>>,
            _rect: Object.assign({ left: 0, top: 0, right: 48, bottom: 48, width: 48, height: 48 }, rect || {}),
            _computedStyle: null,
            style: null as unknown as StyleStub,
            setAttribute(k: string, v: string) { this.attributes[k] = String(v); },
            getAttribute(k: string) { return this.attributes[k]; },
            removeAttribute(k: string) { delete this.attributes[k]; },
            appendChild(c: ElStub) {
                if (c.parentNode && Array.isArray(c.parentNode.children)) {
                    const idx = c.parentNode.children.indexOf(c);
                    if (idx >= 0) c.parentNode.children.splice(idx, 1);
                }
                c.parentNode = el; el.children.push(c); return c;
            },
            contains(target: ElStub) { return el === target || el.children.some((c) => c.contains(target)); },
            addEventListener(type: string, fn: (e: Record<string, unknown>) => void) { (el._listeners[type] = el._listeners[type] || []).push(fn); },
            removeEventListener(type: string, fn: (e: Record<string, unknown>) => void) {
                if (!el._listeners[type]) return;
                el._listeners[type] = el._listeners[type].filter((f) => f !== fn);
            },
            get parentElement() { return el.parentNode; },
            get offsetWidth() { return el._rect.width; },
            get offsetHeight() { return el._rect.height; },
            getBoundingClientRect() {
                if (el.id === 'lm-mb-mobile-picker') {
                    const mCols = /repeat\((\d+)/.exec(el.style.gridTemplateColumns || '');
                    const cols = mCols ? Math.max(1, Number(mCols[1])) : 3;
                    const vis = el.children.filter((c) => !c.hidden).length;
                    const rows = Math.max(1, Math.ceil(Math.max(1, vis) / cols));
                    const w = cols * 44 + (cols - 1) * 8 + 14;
                    const h = rows * 44 + (rows - 1) * 8 + 14;
                    const x = parseFloat(el.style.left) || 0;
                    const y = parseFloat(el.style.top) || 0;
                    return { left: x, top: y, right: x + w, bottom: y + h, width: w, height: h };
                }
                if (el.parentNode && el.parentNode.id === 'lm-mb-mobile-picker') {
                    const mCols = /repeat\((\d+)/.exec(el.parentNode.style.gridTemplateColumns || '');
                    const cols = mCols ? Math.max(1, Number(mCols[1])) : 3;
                    const visIdx = el.parentNode.children.filter((c) => !c.hidden).indexOf(el);
                    const idx = visIdx >= 0 ? visIdx : el.parentNode.children.indexOf(el);
                    const x = (parseFloat(el.parentNode.style.left) || 0) + 7 + (idx % cols) * 52;
                    const y = (parseFloat(el.parentNode.style.top) || 0) + 7 + Math.floor(idx / cols) * 52;
                    return { left: x, top: y, right: x + 44, bottom: y + 44, width: 44, height: 44 };
                }
                return Object.assign({}, el._rect);
            },
            getClientRects() { return (el.hidden || el.style.visibility === 'hidden' || el.style.display === 'none') ? [] : [el.getBoundingClientRect()]; },
            focus() { mctx._focusedEl = el; }
        };
        el.style = makeStyle(el);
        return el;
    };
    const fire = (el: ElStub, type: string, ev?: Record<string, unknown>) => {
        const e = Object.assign({ type, target: el, detail: 1, preventDefault() { }, stopPropagation() { } }, ev || {});
        const list = el._listeners[type] || [];
        for (const fn of list) fn.call(el, e);
        return e;
    };
    const docListeners: Record<string, Array<(e: Record<string, unknown>) => void>> = Object.create(null);
    mctx.document = {
        body: makeEl('body'),
        documentElement: makeEl('html'),
        createElement: (tag: string) => makeEl(tag),
        getElementById() { return null; },
        addEventListener(type: string, fn: (e: Record<string, unknown>) => void) { (docListeners[type] = docListeners[type] || []).push(fn); },
        removeEventListener(type: string, fn: (e: Record<string, unknown>) => void) {
            if (docListeners[type]) docListeners[type] = docListeners[type].filter((f) => f !== fn);
        },
        _fire(type: string, ev?: Record<string, unknown>) {
            const e = Object.assign({ type, preventDefault() { }, stopPropagation() { } }, ev || {});
            for (const fn of (docListeners[type] || [])) fn(e);
        }
    };
    mctx.sp.classList = makeClassList();
    /* the checked DOM casts (mmAsType) take these stubs as elements */
    mctx.HTMLElement = class { static [Symbol.hasInstance](x: unknown) { return !!x && typeof x === 'object' && 'classList' in x; } };
    mctx.mk = (tag: string) => makeEl(tag);
    mctx.drawer = makeEl('div');
    mctx.drawerInsert = (el: ElStub) => mctx.drawer.appendChild(el);
    mctx.getComputedStyle = (el: ElStub) => Object.assign({ getPropertyValue() { return '0px'; } }, (el && el._computedStyle) || {});
    mctx.bEd = makeEl('button', { left: 780, top: 8, width: 32, height: 32, right: 812, bottom: 40 });
    mctx.joyZone = { l: 20, t: 200, r: 160, b: 340 };
    mctx.bFeed = makeEl('button', { left: 740, top: 320, width: 64, height: 64, right: 804, bottom: 384 });
    mctx.bSplit = makeEl('button', { left: 660, top: 320, width: 64, height: 64, right: 724, bottom: 384 });
    mctx.bDbl = makeEl('button', { left: 660, top: 260, width: 44, height: 44, right: 704, bottom: 304 });
    mctx.b16 = makeEl('button', { left: 716, top: 260, width: 44, height: 44, right: 760, bottom: 304 });
    mctx.bCfg = makeEl('div', { left: 60, top: 340, width: 40, height: 40, right: 100, bottom: 380 });
    mctx._manageBtn = null;

    const mbc: { defaultSettings: Record<string, string> | null; f?: unknown } = { defaultSettings: null };
    vm.runInNewContext(main.slice(main.indexOf('var LM_MB_RING_DEFAULT_COLORS'), main.indexOf('var LM_MB_RING_SIZE')) + '; this.f = lmMbSlotColor;', mbc);
    mctx.lmMbSlotColor = mbc.f;
    mctx.lmMbUnitValid = (p) => !!(p && p !== mctx.legendmod && p.player === true && !p._lmRemoved && (!p.slotId || (mctx.lmMbPlayers && mctx.lmMbPlayers.get(p.slotId) === p)));
    mctx.lmMbPendingUnit = () => {
        const r = mctx.lmMbPlayers;
        if (!r || typeof r.pending !== 'function') return null;
        return r.pending();
    };
    mctx.lmMbStatus = (p) => {
        if (!p) return 'disconnected';
        if (p.pending) return 'connecting';
        return p.alive === false ? 'dead' : 'alive';
    };

    vm.createContext(mctx);
    vm.runInContext(mbSrc, mctx);
    /* LMmobile-mb.js not there yet (or blocked): the stand-in does nothing, throws nothing, has no button */
    const standIn = vm.runInContext('(function () { if (mbInstall()) return false; var m = mbMod(); m.cancel(); m.sync(); m.resync(true); m.syncManage(); m.place(); m.build(); ' +
        'return m.button() === null && m.busy() === false && !window.LMMobileMb; })()', mctx);
    check('LMmobile.js without LMmobile-mb.js (loading or failed): the multibox stand-in does nothing and throws nothing', standIn === true);
    vm.runInContext(mobMb + '\nmbInstall(); mbMod().build(); var _t = mbApi._test; this._mb = { bMb: mbApi.button, bMbManage: _t.manage, mbFace: _t.face, mbPanel: _t.panel, ' +
        'syncMbIndicator: mbApi.sync, syncMbManageBtn: mbApi.syncManage, mbPlaceTrigger: mbApi.place, mbPlayerNo: _t.playerNo, mbAttachedCount: _t.attachedCount, ' +
        'mbCancel: mbApi.cancel, mbElVisible: _t.elVisible, mbTriggerVisible: _t.triggerVisible, mbManageAction: _t.manageAction, mbGameplayContext: _t.gameplayContext, ' +
        'mbOpenSelector: _t.openSelector, mbSession: _t.session, mbOverlaps: _t.overlaps, mbPickerGeometryValid: _t.pickerGeometryValid };', mctx);

    const bMb = mctx._mb.bMb();
    mctx._manageBtn = mctx._mb.bMbManage();
    const face = mctx._mb.mbFace();
    const isClosed = () => { const p = mctx._mb.mbPanel(); return !p || p.hidden === true; };
    const makeSlot = (slot: number, opts?: Partial<SlotUnit>): SlotUnit => Object.assign({
        number: slot === 1 ? undefined : slot + 10,
        player: true,
        alive: true,
        socket: { readyState: 1 },
        _connectSeq: 1,
        slotEpoch: 1,
        _lmLife: 1,
        slotId: slot,
        pending: false
    }, opts || {});
    const setReg = (slots: Array<[number, SlotUnit]>, activeSlot: number, pending?: SlotUnit): void => {
        const bySlot = new Map<number, SlotUnit>();
        const bySource = new Map<number, SlotUnit>();
        const hasUnit = slots.some(([s, p]) => s > 1 && p && p.player === true && !p._lmRemoved);
        for (const [s, p] of slots) {
            bySlot.set(s, p);
            if (s === 1 && p) (p as SlotUnit & { multiBoxPlayerExists?: boolean }).multiBoxPlayerExists = hasUnit;
            if (s > 1 && p && p.number) bySource.set(p.number, p);
        }
        const p1 = bySlot.get(1);
        mctx.connection = p1 || null;
        mctx.spects = [...bySlot.entries()].filter(([s]) => s > 1).map(([, p]) => p);
        mctx.multiboxPlayerEnabled = activeSlot > 1 && bySlot.get(activeSlot) ? bySlot.get(activeSlot)!.number! : null;
        mctx.legendmod = p1 || { multiBoxPlayerExists: hasUnit };
        mctx.lmMbPlayers = {
            activeSlot,
            bySource,
            get(s: number) { return bySlot.get(s) || null; },
            entries() { return [...bySlot.entries()]; },
            pending() { return pending || null; }
        };
        mctx._mb.syncMbIndicator();
        mctx._mb.syncMbManageBtn();
    };

    const u1 = makeSlot(1), u2 = makeSlot(2), u4 = makeSlot(4);
    setReg([[1, u1], [2, u2], [4, u4]], 4);
    check('slots: P4 stays P4 when P3 is gone, face shows P4 in P4 colour',
        face.textContent === 'P4' && bMb.style.getPropertyValue('--lm-mb-slot') === '#10B981',
        face.textContent + '/' + bMb.style.getPropertyValue('--lm-mb-slot'));
    setReg([[1, u1], [2, u2], [4, u4]], 1);
    check('slots: P1 in P1 colour when activeSlot === 1',
        face.textContent === 'P1' && bMb.style.getPropertyValue('--lm-mb-slot') === '#FF2FD6');
    mbc.defaultSettings = { mbRingColorP4: '#abc' };
    setReg([[1, u1], [2, u2], [4, u4]], 4);
    check('slots: P4 picks up updated theme colour (#abc -> #aabbcc)',
        face.textContent === 'P4' && bMb.style.getPropertyValue('--lm-mb-slot') === '#aabbcc');

    const uRes = makeSlot(2, { player: false, pending: true });
    setReg([[1, u1], [2, uRes]], 1);
    bMb.style.display = 'none';
    mctx._mb.syncMbManageBtn();
    const fallbackVisible = mctx._manageBtn.hidden === false && mctx._manageBtn.getAttribute('aria-label') === 'misc.mobile.mbManageEnable';
    bMb.style.display = '';
    mctx._mb.syncMbManageBtn();
    check('reserved-only slot: P1 trigger visible, drawer fallback activates on hidden custom trigger',
        bMb.hidden === false && bMb.dataset.pending === '' && bMb.dataset.connecting === '' && mctx._mb.mbAttachedCount() === 1 &&
        mctx._manageBtn.hidden === true && mctx._manageBtn.getAttribute('aria-label') === 'misc.mobile.mbManageEnable' && fallbackVisible,
        bMb.hidden + '/' + bMb.dataset.pending + '/' + mctx._mb.mbAttachedCount() + '/' + fallbackVisible);
    setReg([[1, u1], [2, u2]], 1, u2);
    check('attached pending slot marks trigger data-pending=2 and shows roster manage control',
        bMb.hidden === false && bMb.dataset.pending === '2' &&
        mctx._manageBtn.hidden === false && mctx._manageBtn.getAttribute('aria-label') === 'misc.mobile.mbManageRoster');

    const connectingP2 = makeSlot(2, { pending: true, alive: false });
    setReg([[1, u1], [2, connectingP2]], 1);
    check('attached connecting P2 without pending focus has independent connecting cue',
        bMb.dataset.connecting === '2' && bMb.dataset.pending === '' && face.textContent === 'P1' &&
        (bMb.getAttribute('aria-label') || '').includes('game1.hud.mbConnecting'));
    setReg([[1, u1], [2, u2]], 1);
    check('connection cue clears when P2 becomes alive', bMb.dataset.connecting === '' && face.textContent === 'P1');
    setReg([[1, u1], [2, connectingP2]], 1);
    setReg([[1, u1]], 1);
    check('connection cue clears when connecting P2 is removed', bMb.dataset.connecting === '' && bMb.dataset.pending === '');

    mctx.lmMbPlayers = null;
    mctx.spects = [{ number: 1, player: false }, { number: 2, player: true }, { number: 3, player: false }, { number: 5, player: true }];
    mctx.multiboxPlayerEnabled = 5;
    mctx.legendmod = { multiBoxPlayerExists: true };
    mctx._mb.syncMbIndicator();
    check('legacy fallback: second living unit with Full Map spectator is P3', mctx._mb.mbPlayerNo() === 3 && face.textContent === 'P3');

    setReg([[1, u1]], 1);
    mctx.prefs.mbMode = 'hold';
    mctx.application.multiboxSwapped = [];
    const tHold1 = { identifier: 701, clientX: 20, clientY: 20 };
    fire(bMb, 'touchstart', { changedTouches: [tHold1] });
    tick(350);
    fire(bMb, 'touchend', { changedTouches: [tHold1] });
    fire(bMb, 'click', { detail: 1 });
    const p1HoldActivated = !bMb.hidden && mctx.application.multiboxSwapped.join() === 'enable' && isClosed();
    mctx.prefs.mbMode = 'auto';
    mctx._mb.mbCancel();
    check('P1-only trigger visible by default and legacy mbMode=hold activates once on first touch',
        p1HoldActivated, JSON.stringify({ hidden: bMb.hidden, swapped: mctx.application.multiboxSwapped }));
    mctx.LMPractice.on = true;
    mctx.application.multiboxSwapped = [];
    setReg([[1, u1], [2, u2]], 1);
    fire(bMb, 'touchstart', { changedTouches: [{ identifier: 31, clientX: 20, clientY: 20 }] });
    fire(bMb, 'touchend', { changedTouches: [{ identifier: 31, clientX: 20, clientY: 20 }] });
    check('Practice gates out multibox switcher interaction', mctx.application.multiboxSwapped.length === 0 && isClosed());
    mctx.LMPractice.on = false;
    mctx._replay = true;
    setReg([[1, u1], [2, u2]], 1);
    fire(bMb, 'touchstart', { changedTouches: [{ identifier: 32, clientX: 20, clientY: 20 }] });
    fire(bMb, 'touchend', { changedTouches: [{ identifier: 32, clientX: 20, clientY: 20 }] });
    check('Replay gates out multibox switcher interaction', mctx.application.multiboxSwapped.length === 0 && isClosed());
    mctx._replay = false;

    mctx.application.multiboxSwapped = [];
    mctx.prefs.mbMode = 'auto';
    setReg([[1, u1], [2, u2]], 1);
    fire(bMb, 'touchstart', { changedTouches: [{ identifier: 10, clientX: 20, clientY: 20 }] });
    setReg([[1, u1], [2, u2]], 2);
    tick(80);
    fire(bMb, 'touchend', { changedTouches: [{ identifier: 10, clientX: 20, clientY: 20 }] });
    fire(bMb, 'touchstart', { changedTouches: [{ identifier: 11, clientX: 20, clientY: 20 }] });
    fire(bMb, 'touchend', { changedTouches: [{ identifier: 11, clientX: 20, clientY: 20 }] });
    check('2P instant mode switches immediately on touchstart and accepts rapid 80ms follow-up',
        mctx.application.multiboxSwapped.length === 2 && mctx.application.multiboxSwapped[0] === 'adj:1' && mctx.application.multiboxSwapped[1] === 'adj:1',
        mctx.application.multiboxSwapped.join(','));

    const bPt = (dx?: number, dy?: number) => { const r = bMb.getBoundingClientRect(); return { clientX: r.left + 20 + (dx || 0), clientY: r.top + 20 + (dy || 0) }; };
    mctx.application.multiboxSwapped = [];
    const u3 = makeSlot(3);
    setReg([[1, u1], [2, u2], [3, u3]], 1);
    fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 20 }, bPt())] });
    check('3P tap does not swap on touchstart', mctx.application.multiboxSwapped.length === 0 && isClosed());
    tick(100);
    fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 20 }, bPt(2, 1))] });
    check('3P short tap (<300ms) swaps on release without opening picker',
        mctx.application.multiboxSwapped.length === 1 && mctx.application.multiboxSwapped[0] === 'adj:1' && isClosed());

    mctx.application.multiboxSwapped = [];
    fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 21 }, bPt())] });
    fire(bMb, 'touchmove', { changedTouches: [Object.assign({ identifier: 21 }, bPt(15, 0))] });
    tick(350);
    fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 21 }, bPt(15, 0))] });
    check('3P >10px move cancels hold and release without swapping',
        mctx.application.multiboxSwapped.length === 0 && isClosed());

    mctx.application.multiboxSwapped = [];
    fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 26 }, bPt())] });
    fire(bMb, 'touchcancel', { changedTouches: [Object.assign({ identifier: 26 }, bPt())] });
    tick(350);
    check('touchcancel aborts pending hold without opening or swapping',
        mctx.application.multiboxSwapped.length === 0 && isClosed());

    mctx.application.multiboxSwapped = [];
    fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 22 }, bPt())] });
    mctx.prefs.mbMode = 'instant';
    fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 99 }, bPt())] });
    tick(305);
    const panel = mctx._mb.mbPanel()!;
    check('3P 300ms hold opens picker (ignoring unrelated finger & mid-press mode edit)', !isClosed() && mctx.application.multiboxSwapped.length === 0);
    fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 22 }, bPt())] });
    check('hold-release keeps picker open for second tap', !isClosed());
    const p3Chip = panel.children[2];
    const r3bad = p3Chip.getBoundingClientRect();
    u3.slotEpoch = 2;
    fire(p3Chip, 'touchstart', { changedTouches: [{ identifier: 23, clientX: r3bad.left + 4, clientY: r3bad.top + 4 }] });
    fire(p3Chip, 'touchend', { changedTouches: [{ identifier: 23, clientX: r3bad.left + 4, clientY: r3bad.top + 4 }] });
    check('stale slotEpoch invalidation rejects swap cleanly and closes picker',
        mctx.application.multiboxSwapped.length === 0 && isClosed());

    mctx.prefs.mbMode = 'auto';
    fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 24 }, bPt())] });
    tick(305);
    fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 24 }, bPt())] });
    const r3 = p3Chip.getBoundingClientRect();
    fire(p3Chip, 'touchstart', { changedTouches: [{ identifier: 25, clientX: r3.left + 4, clientY: r3.top + 4 }] });
    fire(p3Chip, 'touchend', { changedTouches: [{ identifier: 25, clientX: r3.left + 4, clientY: r3.top + 4 }] });
    check('chip second-tap touchstart->touchend selects P3 directly and closes picker',
        mctx.application.multiboxSwapped.length === 1 && mctx.application.multiboxSwapped[0] === 'slot:3' && isClosed(),
        mctx.application.multiboxSwapped.join(','));

    mctx.application.multiboxSwapped = [];
    fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 27 }, bPt())] });
    tick(305);
    const r2 = panel.children[1].getBoundingClientRect();
    fire(bMb, 'touchmove', { changedTouches: [{ identifier: 27, clientX: r2.left + 4, clientY: r2.top + 4 }] });
    fire(bMb, 'touchend', { changedTouches: [{ identifier: 27, clientX: r2.left + 4, clientY: r2.top + 4 }] });
    check('hold-drag-release selects P2 chip directly and closes picker',
        mctx.application.multiboxSwapped.length === 1 && mctx.application.multiboxSwapped[0] === 'slot:2' && isClosed());

    mctx.application.multiboxSwapped = [];
    fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 28 }, bPt())] });
    tick(305);
    fire(bMb, 'touchend', { changedTouches: [{ identifier: 28, clientX: 5, clientY: 5 }] });
    check('hold-drag-off-to-empty-space closes picker without swapping',
        mctx.application.multiboxSwapped.length === 0 && isClosed());

    mctx.application.multiboxSwapped = [];
    fire(bMb, 'click', { detail: 0 });
    check('keyboard click (detail=0) cycles multibox slot', mctx.application.multiboxSwapped.length === 1 && mctx.application.multiboxSwapped[0] === 'adj:1');

    mctx.mbStopT = 77;
    mctx._mbStopClearCalls = 0;
    mctx.LMEvents.emit('playerSpawned', { active: false });
    const inactiveKept = mctx.mbStopT === 77 && mctx._mbStopClearCalls === 0;
    mctx.LMEvents.emit('playerSpawned', { active: true });
    check('#79 lifecycle forwarding: active playerSpawned cancels mbStopT while inactive does not',
        inactiveKept && mctx.mbStopT === null && mctx._mbStopClearCalls === 1,
        inactiveKept + '/' + mctx.mbStopT + '/' + mctx._mbStopClearCalls);

    setReg([[1, u1], [2, u2]], 1);
    const prevDrawer = mctx.drawer, prevDrawerInsert = mctx.drawerInsert;
    let layoutRefreshes = 0;
    mctx.layoutRefresh = () => { layoutRefreshes++; };
    const prevJoyZone = mctx.joyZone;
    mctx.joyZone = { l: -20, t: -20, r: 980, b: 580 };
    mctx._mb.mbPlaceTrigger();
    const inDrawerFallback = bMb.parentNode === mctx.drawer && bMb.style.position === 'relative' && bMb.style.visibility === '';
    mctx.joyZone = prevJoyZone;
    mctx._mb.mbPlaceTrigger();
    const backFloating = bMb.parentNode === mctx.document.body && bMb.style.position === 'fixed' && bMb.style.visibility === 'visible';
    mctx.drawer = prevDrawer; mctx.drawerInsert = prevDrawerInsert; mctx.layoutRefresh = undefined;
    check('#79 mbPlaceTrigger falls back into utility drawer when space is blocked and restores floating placement when free',
        inDrawerFallback && backFloating && layoutRefreshes >= 2,
        JSON.stringify({ inDrawerFallback, backFloating, layoutRefreshes }));

    {
        const mStatsEl = makeEl('div');
        const origStats = makeEl('div');
        const spEl = { classList: makeClassList() };
        const stH = cutIn(mob, "            mStats.addEventListener('touchstart', function (e) {", '            /* position #lm-stats', 'LMmobile.js');
        const mgH = body(mobMb, '        function mbManageAction() {')!;
        const sctx = {
            mStats: mStatsEl,
            sp: spEl,
            rootL: { style: { opacity: '' } },
            leftOpacity: () => '0.55',
            setSettingsOpen(open: unknown) { spEl.classList.toggle('on', !!open); sctx.rootL.style.opacity = sctx.leftOpacity(); },
            prefs: { mbMode: 'auto' },
            mbAttachedCount: () => 2,
            mbGameplayContext: () => true,
            mbCancel() { },
            syncMbIndicator() { },
            defaultmapsettings: { showStats: true },
            application: { displayStats() { } },
            document: { getElementById: (id: string) => (id === 'stats-hud' ? origStats : null) }
        } as unknown as {
            window: unknown;
            mStats: ElStub;
            sp: { classList: ClassListStub };
            rootL: { style: { opacity: string } };
            leftOpacity(): string;
            mbManageAction(): void;
        };
        sctx.window = sctx;
        vm.createContext(sctx);
        vm.runInContext(stH + '\n' + mgH, sctx);
        const touchStats = () => sctx.mStats._listeners.touchstart.forEach((fn) => fn({ preventDefault() { } }));
        sctx.mbManageAction();
        const afterManageOpen = origStats.style.getPropertyValue('display');
        touchStats();
        const afterBadgeTap = origStats.style.getPropertyValue('display');
        touchStats();
        const afterBadgeReopen = origStats.style.getPropertyValue('display');
        sctx.mbManageAction();
        const afterManageClose = origStats.style.getPropertyValue('display');
        check('#79 #lm-stats badge and mbManageAction toggle #stats-hud cleanly without one-tap desync',
            afterManageOpen === 'block' && afterBadgeTap === 'none' && afterBadgeReopen === 'block' && afterManageClose === 'none',
            JSON.stringify({ afterManageOpen, afterBadgeTap, afterBadgeReopen, afterManageClose }));
    }

    {
        mctx.sp.classList = makeClassList();
        mctx.prefs.mbMode = 'auto';
        setReg([[1, u1], [2, u2], [3, u3]], 1);
        mctx.application.multiboxSwapped = [];
        mctx.sp.classList.add('on');
        fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 41 }, bPt())] });
        fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 41 }, bPt())] });
        check('MB-M16: gear settings panel open blocks multibox switcher tap', mctx.application.multiboxSwapped.length === 0 && isClosed());
        mctx.sp.classList.remove('on');

        const slotWrap = makeEl('div'); slotWrap.className = 'lm-ed-slot'; slotWrap.style.display = 'none';
        const prevParent = bMb.parentNode!;
        slotWrap.appendChild(bMb);
        fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 42 }, bPt())] });
        fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 42 }, bPt())] });
        check('MB-M16: hidden .lm-ed-slot parent blocks switcher interaction', mctx.application.multiboxSwapped.length === 0 && isClosed());
        prevParent.appendChild(bMb);

        fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 43 }, bPt())] });
        u2.slotEpoch = 9;
        tick(310);
        fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 43 }, bPt())] });
        check('MB-M16: roster change mid-hold aborts hold timer cleanly without swapping or opening',
            mctx.application.multiboxSwapped.length === 0 && isClosed());
        u2.slotEpoch = 1;

        fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 44 }, bPt())] });
        mctx._timers.clear();
        mctx._now += 320;
        fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 44 }, bPt())] });
        check('MB-M16: throttled hold release (>=300ms) opens selector instead of cycling', !isClosed() && mctx.application.multiboxSwapped.length === 0);
        fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 45 }, bPt())] });
        fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 45 }, bPt())] });

        const panel2 = mctx._mb.mbPanel()!;
        const mmEl = makeEl('div', { left: 600, top: 0, right: 844, bottom: 295, width: 244, height: 295 });
        const origGetById = mctx.document.getElementById;
        mctx.document.getElementById = (id: string) => (id === 'minimap-hud' ? mmEl : origGetById(id));
        mctx._mb.mbPlaceTrigger();
        fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 46 }, bPt())] });
        tick(310);
        fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 46 }, bPt())] });
        const colsUsed = panel2.style.gridTemplateColumns || '';
        const p2Chip = panel2.children[1];
        bMb._rect.left += 30; bMb._rect.right += 30;
        const r2Bad = p2Chip.getBoundingClientRect();
        fire(p2Chip, 'touchstart', { changedTouches: [{ identifier: 47, clientX: r2Bad.left + 4, clientY: r2Bad.top + 4 }] });
        fire(p2Chip, 'touchend', { changedTouches: [{ identifier: 47, clientX: r2Bad.left + 4, clientY: r2Bad.top + 4 }] });
        check('MB-M17: geometry shift invalidates open selector tap cleanly', mctx.application.multiboxSwapped.length === 0 && isClosed());
        bMb._rect.left -= 30; bMb._rect.right -= 30;

        mctx.application.multiboxSwapped = [];
        fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 471 }, bPt())] });
        tick(310);
        const oldChipRect = panel2.children[1].getBoundingClientRect();
        const prevPanelLeft = panel2.style.left;
        panel2.style.left = (parseFloat(panel2.style.left || '0') + 60) + 'px';
        fire(bMb, 'touchend', { changedTouches: [{ identifier: 471, clientX: oldChipRect.left + 4, clientY: oldChipRect.top + 4 }] });
        check('C11: chip layout shift after opening cancels hold-drag selection', mctx.application.multiboxSwapped.length === 0 && isClosed());
        panel2.style.left = prevPanelLeft;

        mctx.application.multiboxSwapped = [];
        fire(bMb, 'touchstart', { timeStamp: mctx._now, changedTouches: [Object.assign({ identifier: 472 }, bPt())] });
        const tapEventEnd = mctx._now + 90;
        mctx._now += 350;
        fire(bMb, 'touchend', { timeStamp: tapEventEnd, changedTouches: [Object.assign({ identifier: 472 }, bPt())] });
        check('C11: short physical tap (e.timeStamp delta <300ms) remains a tap despite dispatch delay',
            mctx.application.multiboxSwapped.join() === 'adj:1' && isClosed());

        mctx.application.multiboxSwapped = [];
        fire(bMb, 'touchstart', { timeStamp: mctx._now, changedTouches: [Object.assign({ identifier: 473 }, bPt())] });
        mctx._now += 350;
        fire(bMb, 'touchend', { timeStamp: mctx._now, changedTouches: [Object.assign({ identifier: 473 }, bPt())] });
        check('C11: delayed hold (>300ms e.timeStamp) never triggers unintended short-tap swap',
            mctx.application.multiboxSwapped.length === 0);
        mctx._mb.mbCancel();

        mctx.application.multiboxSwapped = [];
        fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 474 }, bPt())] });
        const prevU3Epoch = u3.slotEpoch;
        u3.slotEpoch++;
        mctx.LMEvents.emit('playerRemoved', { active: false });
        fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 474 }, bPt())] });
        check('C11: adaptive gesture cancelled on roster replacement via playerRemoved', mctx.application.multiboxSwapped.length === 0 && isClosed());
        u3.slotEpoch = prevU3Epoch;

        mctx.application.multiboxSwapped = [];
        mctx.lmMbPlayers = null;
        mctx.legendmod = u1;
        mctx.spects = [u2, u3];
        mctx.multiboxPlayerEnabled = 0;
        mctx._mb.syncMbIndicator();
        fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 475 }, bPt())] });
        tick(90);
        fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 475 }, bPt())] });
        check('C11: legacy adaptive short tap stays functional without lmMbPlayers', mctx.application.multiboxSwapped.join() === 'adj:1');
        setReg([[1, u1], [2, u2], [3, u3]], 1);

        const savedW = mctx.innerWidth, savedH = mctx.innerHeight;
        const savedVvW = mctx.visualViewport.width, savedVvH = mctx.visualViewport.height;
        mctx.innerWidth = 40; mctx.innerHeight = 40;
        mctx.visualViewport.width = 40; mctx.visualViewport.height = 40;
        fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 48 }, bPt())] });
        tick(310);
        const abortedTiny = isClosed();
        fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 48 }, bPt())] });
        mctx.innerWidth = savedW; mctx.innerHeight = savedH;
        mctx.visualViewport.width = savedVvW; mctx.visualViewport.height = savedVvH;
        mctx.document.getElementById = origGetById;
        check('MB-M17: panel lays out dynamically (' + colsUsed + ') and aborts on tiny viewport', /^repeat\([1-3],44px\)$/.test(colsUsed) && abortedTiny, colsUsed);

        mctx.document.body.classList.add('lm-ed-on');
        bMb.style.visibility = 'hidden';
        mctx._mb.mbPlaceTrigger();
        const keptHiddenInEditor = bMb.style.visibility === 'hidden';
        mctx.document.body.classList.remove('lm-ed-on');
        mctx._mb.mbPlaceTrigger();
        check('0e5b88252/MB-M17: mbPlaceTrigger leaves bMb visibility untouched while editor is open', keptHiddenInEditor);

        {
            const panel3 = mctx._mb.mbPanel()!;
            const origGetById2 = mctx.document.getElementById;
            const savedJoy = mctx.joyZone;
            const savedW2 = mctx.innerWidth, savedH2 = mctx.innerHeight;
            const savedVvW2 = mctx.visualViewport.width, savedVvH2 = mctx.visualViewport.height;
            const savedFeed = Object.assign({}, mctx.bFeed._rect);
            const savedSplit = Object.assign({}, mctx.bSplit._rect);
            const savedDbl = Object.assign({}, mctx.bDbl._rect);
            const saved16 = Object.assign({}, mctx.b16._rect);
            const setBox = (el: ElStub, l: number, t: number, w: number, h: number) => { el._rect = { left: l, top: t, right: l + w, bottom: t + h, width: w, height: h }; };
            const placeBMb = (l: number, t: number) => {
                bMb.style.left = l + 'px'; bMb.style.top = t + 'px';
                bMb._rect = { left: l, top: t, right: l + 48, bottom: t + 48, width: 48, height: 48 };
            };
            const overlapsCombat = (pr: RectBox) => [mctx.bSplit, mctx.bFeed, mctx.bDbl, mctx.b16].some((el) =>
                mctx._mb.mbOverlaps(pr, el.getBoundingClientRect(), 4)) ||
                (!!mctx.joyZone && mctx._mb.mbOverlaps(pr, { left: mctx.joyZone.l, top: mctx.joyZone.t, right: mctx.joyZone.r, bottom: mctx.joyZone.b, width: mctx.joyZone.r - mctx.joyZone.l, height: mctx.joyZone.b - mctx.joyZone.t }, 4));

            setReg([[1, u1], [2, u2], [3, u3], [4, u4]], 1);
            mctx.innerWidth = 400; mctx.innerHeight = 120;
            mctx.visualViewport.width = 400; mctx.visualViewport.height = 120;
            setBox(mctx.bFeed, 340, 60, 48, 48); setBox(mctx.bSplit, 280, 60, 48, 48);
            setBox(mctx.bDbl, 280, 10, 40, 40); setBox(mctx.b16, 340, 10, 40, 40);
            mctx.joyZone = { l: 0, t: 0, r: 40, b: 120 };
            placeBMb(180, 62);
            const abortedPh14 = !mctx._mb.mbOpenSelector(mctx._mb.mbSession()) && isClosed();
            mctx._mb.mbCancel();

            setReg([[1, u1], [2, u2], [3, u3]], 1);
            mctx.innerWidth = savedW2; mctx.innerHeight = savedH2;
            mctx.visualViewport.width = savedVvW2; mctx.visualViewport.height = savedVvH2;
            mctx.joyZone = { l: 0, t: 0, r: 498, b: 390 };
            setBox(mctx.bSplit, 622, 100, 60, 280);
            setBox(mctx.bFeed, 690, 100, 60, 280);
            setBox(mctx.bDbl, 622, 10, 44, 44);
            setBox(mctx.b16, 680, 10, 44, 44);
            placeBMb(536, 330);
            const open2 = mctx._mb.mbOpenSelector(mctx._mb.mbSession());
            const cols2 = panel3.style.gridTemplateColumns, rect2 = panel3.getBoundingClientRect();
            mctx._mb.mbCancel();

            setBox(mctx.bSplit, 570, 100, 60, 280);
            placeBMb(508, 330);
            const open1 = mctx._mb.mbOpenSelector(mctx._mb.mbSession());
            const cols1 = panel3.style.gridTemplateColumns, rect1 = panel3.getBoundingClientRect();
            mctx._mb.mbCancel();

            const lbHud = makeEl('div', { left: 480, top: 0, right: 844, bottom: 390, width: 364, height: 390 });
            mctx.document.getElementById = (id: string) => (id === 'leaderboard-hud' ? lbHud : origGetById2(id));
            const openPass1Hud = mctx._mb.mbOpenSelector(mctx._mb.mbSession());
            const colsPass1 = panel3.style.gridTemplateColumns, rectPass1 = panel3.getBoundingClientRect();
            const p3c = panel3.children[2].getBoundingClientRect();
            mctx.application.multiboxSwapped = [];
            fire(panel3.children[2], 'touchstart', { changedTouches: [{ identifier: 511, clientX: p3c.left + 4, clientY: p3c.top + 4 }] });
            fire(panel3.children[2], 'touchend', { changedTouches: [{ identifier: 511, clientX: p3c.left + 4, clientY: p3c.top + 4 }] });
            const pass1CommitOk = mctx.application.multiboxSwapped.join() === 'slot:3' && isClosed();

            const q1Btn = makeEl('button', { left: 502, top: 100, width: 64, height: 220, right: 566, bottom: 320 });
            mctx._extraControls = { q1: q1Btn };
            const abortedCombatBlock = !mctx._mb.mbOpenSelector(mctx._mb.mbSession()) && isClosed();
            mctx._extraControls = null;
            mctx.document.getElementById = origGetById2;

            mctx.joyZone = null;
            mctx.jId = 7; mctx.org = { x: 536, y: 200 }; mctx.JR = 55;
            setBox(mctx.bSplit, 570, 100, 60, 280);
            setBox(mctx.bFeed, 430, 100, 60, 280);
            const abortedHeldJoy = !mctx._mb.mbOpenSelector(mctx._mb.mbSession()) && isClosed();
            mctx.jId = null;

            mctx.joyZone = { l: 20, t: 200, r: 160, b: 340 };
            mctx.bFeed._rect = savedFeed; mctx.bSplit._rect = savedSplit; mctx.bDbl._rect = savedDbl; mctx.b16._rect = saved16;
            mctx._mb.mbPlaceTrigger();
            mctx._mb.mbOpenSelector(mctx._mb.mbSession());
            const openPr = panel3.getBoundingClientRect();
            mctx.innerWidth = Math.floor(openPr.right) - 20;
            mctx.visualViewport.width = mctx.innerWidth;
            const invalidOnVpShrink = !mctx._mb.mbPickerGeometryValid();
            mctx.innerWidth = savedW2; mctx.visualViewport.width = savedVvW2;
            mctx.bSplit._rect = { left: openPr.left + 4, top: openPr.top + 4, right: openPr.left + 68, bottom: openPr.top + 68, width: 64, height: 64 };
            const invalidOnMovedCombat = !mctx._mb.mbPickerGeometryValid();
            mctx.bSplit._rect = savedSplit;
            const movedMm = makeEl('div', { left: openPr.left, top: openPr.top, right: openPr.left + 80, bottom: openPr.top + 80, width: 80, height: 80 });
            mctx.document.getElementById = (id: string) => (id === 'minimap-hud' ? movedMm : origGetById2(id));
            const invalidOnMovedHud = !mctx._mb.mbPickerGeometryValid();
            mctx.document.getElementById = origGetById2;
            mctx._mb.mbCancel();

            mctx.joyZone = savedJoy;
            mctx._mb.mbPlaceTrigger();
            check('#79 picker ph=+14, combat-safe 3->2->1 layout matrix, pass-1 HUD relaxation, joystick avoidance & moved obstacle/viewport guard',
                abortedPh14 && open2 && cols2 === 'repeat(2,44px)' && !overlapsCombat(rect2) &&
                open1 && cols1 === 'repeat(1,44px)' && !overlapsCombat(rect1) &&
                openPass1Hud && colsPass1 === 'repeat(1,44px)' && !overlapsCombat(rectPass1) && pass1CommitOk &&
                abortedCombatBlock && abortedHeldJoy && invalidOnVpShrink && invalidOnMovedCombat && invalidOnMovedHud,
                JSON.stringify({ abortedPh14, cols2, cols1, colsPass1, pass1CommitOk, abortedCombatBlock, abortedHeldJoy, invalidOnVpShrink, invalidOnMovedCombat, invalidOnMovedHud }));
        }

        {
            const winResizeSrc = cutIn(mob, "        window.addEventListener('resize', function () {", "        canvas.addEventListener('touchstart'", 'LMmobile.js');
            const vvSrc = cutIn(mob, "        if ('visualViewport' in window && window.visualViewport) {", '        /* ═══', 'LMmobile.js');
            vm.runInContext('var asp = 1, jId = null, pOn = false; function jHide() {} function debouncedReposition() {}\n' +
                winResizeSrc + '\n' + vvSrc, mctx);
            setReg([[1, u1], [2, u2], [3, u3]], 1);
            mctx._mb.mbPlaceTrigger();
            mctx.application.multiboxSwapped = [];
            fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 601 }, bPt())] });
            mctx._fireWin('resize');
            tick(350);
            fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 601 }, bPt())] });
            const winCancelHold = mctx.application.multiboxSwapped.length === 0 && isClosed();
            fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 602 }, bPt())] });
            tick(310);
            const openBeforeWin = !isClosed();
            mctx._fireWin('resize');
            const winCancelOpen = openBeforeWin && isClosed();
            fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 603 }, bPt())] });
            tick(310);
            const openBeforeVv = !isClosed();
            mctx.visualViewport._fire('resize');
            const vvResizeCancel = openBeforeVv && isClosed();
            fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 604 }, bPt())] });
            mctx.visualViewport._fire('scroll');
            tick(350);
            fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 604 }, bPt())] });
            const vvScrollCancel = isClosed() && mctx.application.multiboxSwapped.length === 0;
            check('#79 window resize and visualViewport resize/scroll call mbCancel() on open picker & pending hold',
                winCancelHold && winCancelOpen && vvResizeCancel && vvScrollCancel,
                JSON.stringify({ winCancelHold, winCancelOpen, vvResizeCancel, vvScrollCancel }));
        }

        {
            const setSettingsSrc = body(mob, '        function setSettingsOpen(')!;
            const gearSrc = body(mob, "bCfg.addEventListener('touchstart', function (e) {") + ');';
            vm.runInContext('function leftOpacity() { return "0.55"; } function positionSettingsPanel() {}\n' + setSettingsSrc + '\n' + gearSrc, mctx);
            setReg([[1, u1], [2, u2], [3, u3]], 1);
            mctx.application.multiboxSwapped = [];
            mctx.sp.classList!.remove('on');
            fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 610 }, bPt())] });
            fire(mctx.bCfg, 'touchstart', { changedTouches: [{ identifier: 611, clientX: 70, clientY: 350 }] });
            tick(350);
            fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 610 }, bPt())] });
            const gearCancelledHold = mctx.sp.classList!.contains('on') && isClosed() && mctx.application.multiboxSwapped.length === 0;
            mctx.sp.classList!.remove('on');

            setReg([[1, u1]], 1);
            mctx.application.multiboxSwapped = [];
            bMb.style.display = 'none';
            mctx._mb.syncMbManageBtn();
            fire(mctx._manageBtn, 'click', {});
            const gameplayFallbackWorks = !mctx._manageBtn.hidden && mctx.application.multiboxSwapped.join() === 'enable';
            bMb.style.display = '';
            mctx._mb.syncMbManageBtn();

            const refused: boolean[] = [];
            mctx.application.multiboxSwapped = [];
            mctx._menu = true; fire(mctx._manageBtn, 'click', {}); refused.push(mctx.application.multiboxSwapped.length === 0); mctx._menu = false;
            mctx.sp.classList!.add('on'); mctx._mb.mbManageAction(); refused.push(mctx.application.multiboxSwapped.length === 0); mctx.sp.classList!.remove('on');
            mctx.document.hidden = true; mctx._mb.mbManageAction(); refused.push(mctx.application.multiboxSwapped.length === 0); mctx.document.hidden = false;
            mctx.document.body.classList.add('lm-ed-on'); mctx._mb.mbManageAction(); refused.push(mctx.application.multiboxSwapped.length === 0); mctx.document.body.classList.remove('lm-ed-on');
            mctx.LMPractice.on = true; mctx._mb.mbManageAction(); refused.push(mctx.application.multiboxSwapped.length === 0); mctx.LMPractice.on = false;
            mctx._replay = true; mctx._mb.mbManageAction(); refused.push(mctx.application.multiboxSwapped.length === 0); mctx._replay = false;
            check('#79/#111 gear button cancels active hold; relocated #lm-mb-manage works in gameplay fallback while refusing menu/settings/hidden/editor/practice/replay',
                gearCancelledHold && gameplayFallbackWorks && refused.every(Boolean),
                JSON.stringify({ gearCancelledHold, gameplayFallbackWorks, refused }));
        }

        {
            setReg([[1, u1], [2, u2]], 1);
            bMb.style.left = '333px';
            setReg([[1, u1], [2, u2]], 2);
            const p2Label = face.textContent === 'P2' && bMb.style.left === '333px';
            setReg([[1, u1], [2, u2]], 1);
            const p1Label = face.textContent === 'P1' && bMb.style.left === '333px';
            mctx._mb.mbPlaceTrigger();
            check('#79 mbLayoutSig stability keeps trigger placement untouched across P1<->P2 swaps', p2Label && p1Label);
        }

        {
            mctx.prefs.mbMode = 'hold';
            setReg([[1, u1], [2, u2]], 1);
            mctx.application.multiboxSwapped = [];
            fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 620 }, bPt())] });
            setReg([[1, u1]], 1);
            mctx.LMEvents.emit('playerRemoved', { active: false });
            tick(350);
            fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 620 }, bPt())] });
            const shrinkHoldAborted = !bMb.hidden && isClosed() && mctx.application.multiboxSwapped.length === 0;

            setReg([[1, u1], [2, u2], [3, u3]], 1);
            fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 621 }, bPt())] });
            tick(310);
            const opened3 = !isClosed();
            setReg([[1, u1], [2, u2]], 1);
            mctx.LMEvents.emit('playerRemoved', { active: false });
            const shrinkOpenAborted = opened3 && isClosed();
            fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 621 }, bPt())] });

            setReg([[1, u1]], 1);
            mctx.application.multiboxSwapped = [];
            fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 622 }, bPt())] });
            tick(350);
            const singleNoPicker = !bMb.hidden && isClosed();
            fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 622 }, bPt())] });
            mctx.prefs.mbMode = 'auto';
            check('#79/#111 default-visible trigger aborts hold/open picker cleanly on roster shrinkage',
                shrinkHoldAborted && shrinkOpenAborted && singleNoPicker,
                JSON.stringify({ shrinkHoldAborted, shrinkOpenAborted, singleNoPicker }));
        }

        {
            setReg([[1, u1], [2, u2], [3, u3]], 1);
            mctx.application.multiboxSwapped = [];
            fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 630 }, bPt())] });
            u2._lmLife++;
            mctx.LMEvents.emit('playerDied', { active: false });
            u2._lmLife++;
            mctx.LMEvents.emit('playerSpawned', { active: false });
            tick(90);
            fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 630 }, bPt())] });
            check('#79 same-occupant _lmLife change preserves adaptive short-tap cycle',
                mctx.application.multiboxSwapped.join() === 'adj:1' && isClosed(), mctx.application.multiboxSwapped.join());
        }

        {
            const elVis = makeEl('button');
            const v0 = mctx._mb.mbElVisible(elVis);
            elVis.style.opacity = '0'; const vOp0 = mctx._mb.mbElVisible(elVis); elVis.style.opacity = '';
            elVis.style.pointerEvents = 'none'; const vPeNone = mctx._mb.mbElVisible(elVis); elVis.style.pointerEvents = '';
            elVis._computedStyle = { opacity: '0' }; const vCsOp0 = mctx._mb.mbElVisible(elVis);
            elVis._computedStyle = { pointerEvents: 'none' }; const vCsPeNone = mctx._mb.mbElVisible(elVis);
            elVis._computedStyle = null;
            const edSlot = makeEl('div'); edSlot.className = 'lm-ed-slot'; edSlot.classList.add('lm-ed-slot');
            edSlot._computedStyle = { pointerEvents: 'none' };
            const prevParent = bMb.parentNode!;
            edSlot.appendChild(bMb);
            const slotTriggerOk = mctx._mb.mbTriggerVisible();
            edSlot.style.opacity = '0';
            const slotOp0Hidden = !mctx._mb.mbTriggerVisible();
            edSlot.style.opacity = '';
            prevParent.appendChild(bMb);

            setReg([[1, u1], [2, u2], [3, u3]], 1);
            mctx.application.multiboxSwapped = [];
            fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 640 }, bPt())] });
            tick(310);
            fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 640 }, bPt())] });
            const panel4 = mctx._mb.mbPanel()!;
            const r3b = panel4.children[2].getBoundingClientRect();
            fire(panel4.children[2], 'touchstart', { changedTouches: [{ identifier: 641, clientX: r3b.left + 4, clientY: r3b.top + 4 }] });
            fire(panel4.children[2], 'touchend', { changedTouches: [{ identifier: 999, clientX: 5, clientY: 5 }, { identifier: 641, clientX: r3b.left + 4, clientY: r3b.top + 4 }] });
            const simChipOk = mctx.application.multiboxSwapped.join() === 'slot:3' && isClosed();

            mctx._focusedEl = null;
            fire(bMb, 'keydown', { key: 'ArrowDown' });
            const arrowDownFocused = !isClosed() && mctx._focusedEl === panel4.children[0];
            mctx._mb.mbCancel();
            mctx._focusedEl = null;
            fire(bMb, 'keydown', { key: 'ArrowUp' });
            const arrowUpFocused = !isClosed() && mctx._focusedEl === panel4.children[0];
            mctx._mb.mbCancel();

            check('#79 mbElVisible opacity/pointerEvents, simultaneous chip touchend & ArrowDown/ArrowUp chip focus',
                v0 && !vOp0 && !vPeNone && !vCsOp0 && !vCsPeNone && slotTriggerOk && slotOp0Hidden && simChipOk && arrowDownFocused && arrowUpFocused,
                JSON.stringify({ v0, vOp0, vPeNone, vCsOp0, vCsPeNone, slotTriggerOk, slotOp0Hidden, simChipOk, arrowDownFocused, arrowUpFocused }));
        }
    }
}

// ── decision 8: the phone buttons while the main player (P1) is dead or spectating
{
    const W = mbaction.world();
    const h = (name: string): string | null => { const b = body(mob, name + ".addEventListener('touchstart', function (e) {"); return b ? b + ');' : null; };
    const parts = [h('bSplit'), h('bDbl'), h('b16'), h('bFeed'), body(mob, "bFeed.addEventListener('touchend', function (e) {"),
        cutIn(mob, '        var lastActionByKey = {};', '        /* ═══', 'LMmobile.js'), body(mob, 'function feedStart() {'), body(mob, 'function feedStop() {')];
    if (W.missing || parts.some((p) => !p)) check('phone button / action code found', false);
    else {
        interface TouchBtn {
            n: string;
            h: Record<string, (e: { preventDefault(): void; stopPropagation(): void; targetTouches: unknown[] }) => void>;
            addEventListener(t: string, f: (e: { preventDefault(): void; stopPropagation(): void; targetTouches: unknown[] }) => void): void;
        }
        const c = W.ctx as unknown as {
            Date: DateConstructor;
            bSplit: TouchBtn; bDbl: TouchBtn; b16: TouchBtn; bFeed: TouchBtn;
            prefs: { tapHaptic: boolean };
            vibrate(): void;
        };
        const btn = (n: string): TouchBtn => ({ n, h: {}, addEventListener(t: string, f) { this.h[t] = f; } });
        Object.assign(c, { bSplit: btn('split'), bDbl: btn('dbl'), b16: btn('16'), bFeed: btn('feed'), prefs: { tapHaptic: false }, vibrate() { } });
        let clock = 0;
        c.Date = { now: () => (clock += 1000) } as unknown as DateConstructor;
        vm.runInContext('var feedMacroOn = false;\nfunction feedWatch() { }\nfunction isMenuVisible() { return !!window._menu; }\n' + parts.slice(5).join('\n') +
            '\nwindow._lmMobileFeedHeld = function () { return feedMacroOn; };\n' + parts.slice(0, 4).join('\n') + '\n' + parts[4] + ');', c as unknown as vm.Context);
        const touchEv = { preventDefault() { }, stopPropagation() { }, targetTouches: [] as unknown[] };
        const tap = (b: 'bSplit' | 'bDbl' | 'b16' | 'bFeed') => {
            c[b].h.touchstart(touchEv);
            if (b === 'bFeed') { W.advance(100); c.bFeed.h.touchend(touchEv); }
            W.advance(2000);
        };
        for (const b of ['bSplit', 'bDbl', 'b16', 'bFeed'] as const) {
            W.state({ main: 'alive', focus: 0 }); tap(b); const ref = W.kinds('main');
            const got = ['dead', 'spectating'].map((m) => { W.state({ main: m, focus: 2 }); tap(b); return W.kinds('u2') === ref && W.count('main') === 0; });
            const none = ['dead', 'stale'].map((u) => { W.state({ main: 'dead', unit: u, focus: 2 }); tap(b); return W.log.length === 0; });
            check('phone ' + c[b].n + ' button, P1 dead / spectating, living P2 selected: P2 gets what P1 gets; P2 dead / closed socket: nothing',
                ref.length > 0 && got.every(Boolean) && none.every(Boolean), ref);
        }
        W.state({ main: 'dead', focus: 2 }); W.ctx._menu = true; tap('bSplit'); tap('bFeed');
        check('phone buttons with the menu open: nothing, also for a living P2', W.log.length === 0);
        const canvas = { tagName: 'CANVAS', closest: () => null };
        W.state({ main: 'spectating', focus: 2 }); let picked = 0;
        const lmSpec = W.lm() as unknown as {
            _lmSpecCellPick?: () => void;
            _lmSpecClickAt(c: unknown, x: number, y: number): boolean;
            _cursorCalls: number;
            clientX: number;
        };
        lmSpec._lmSpecCellPick = () => { picked++; };
        const taken = lmSpec._lmSpecClickAt(canvas, 300, 200);
        check('P1 spectating, living P2 selected: a tap on the game is no follow pick (the aim of P2 stays)', taken === false && picked === 0 && !lmSpec._cursorCalls && lmSpec.clientX === 0);
        picked = 0; W.state({ main: 'spectating', focus: 0 }); lmSpec._lmSpecCellPick = () => { picked++; };
        check('P1 spectating, no unit selected: a tap still picks the player to follow', lmSpec._lmSpecClickAt(canvas, 300, 200) === true && picked === 1);
    }
}

// ── never hide player UI (AGENTS.md)
{
    const css = cutIn(mob, 'css.textContent =', 'document.head.appendChild(css);', 'LMmobile.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/'\s*\+\s*'/g, '');
    const rules = css.match(/[^'{}]*#target-(panel-)?hud[^'{}]*\{[^}]*\}/g) || [];
    check('phone CSS: the target HUD is placed (top centre), not hidden', rules.length > 0 && rules.every((r) => !/display\s*:\s*none/.test(r.slice(r.indexOf('{')))) && rules.some((r) => /top:(24px|var\(--lm-ph-t0,24px\))/.test(r)), rules.join(' '));
}

console.log(fail ? fail + ' check(s) failed' : 'all phone extras checks passed');
process.exit(fail ? 1 : 0);
