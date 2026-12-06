/* Gamepad checks: runs ogario/gamepad.js against simulated controllers (lifecycle, button map,
 * held hotkeys, inverted axes, trigger threshold, profile and storage validation, the buttons
 * bound in the Hotkeys window and the old own actions read as their hotkey commands).
 * node developers/tests/gamepad.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
import path = require('path');
import mbaction = require('./lib/mbaction');
import v8 = require('v8');
import perfHooks = require('perf_hooks');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const src = _lmReadSource(process.argv[2] || path.join(__dirname, '..', '..', 'ogario', 'gamepad.js'));
/* the core's rule for removed / merged commands (keys and pad buttons) */
const v4 = _lmReadSource(path.join(__dirname, '..', '..', 'ogario', 'ogario.v4.js'));
const rnA = v4.indexOf('function lmRenameOldHotkeys(map) {'), rnB = v4.indexOf('\n}', rnA);
const renameSrc = v4.slice(rnA, rnB + 2);
/* the real hotkey commands: a pad button runs the same command as its key (no own fallbacks) */
const hkSrc = _lmReadSource(path.join(__dirname, '..', '..', 'ogario', 'hotkeysCommand.js'));

interface PadButton { pressed: boolean; value?: number }
interface PadMock {
    index: number;
    id: string;
    connected: boolean;
    mapping?: string;
    buttons: PadButton[];
    axes: number[];
    vibrationActuator?: { playEffect(t: string, o: { duration: number }): Promise<void> };
}
let raf: Array<() => void> = [];
const listeners: Record<string, (ev?: { gamepad: { index: number; id: string } }) => void> = {};
const dlisteners: Record<string, () => void> = {};
let pads: PadMock[] = [], moves: Array<[number, number]> = [], calls: string[] = [], focus = true;
const canvas = { dispatchEvent(e: { type: string; clientX?: number; clientY?: number }) { if (e.type === 'mousemove') moves.push([e.clientX!, e.clientY!]); } };
class SimpleEvent { type: string; constructor(t: string) { this.type = t; } }
class SimpleMouseEvent { type: string; clientX?: number; clientY?: number; constructor(t: string, o?: Record<string, unknown>) { this.type = t; Object.assign(this, o); } }
class SimpleWheelEvent { type: string; deltaY?: number; constructor(t: string, o?: Record<string, unknown>) { this.type = t; Object.assign(this, o); } }
const ctx: Record<string, unknown> = {
    window: null, innerWidth: 1000, innerHeight: 800,
    navigator: { getGamepads: () => pads },
    document: { hidden: false, hasFocus: () => focus, activeElement: null, getElementById: (id: string) => id === 'canvas' ? canvas : null, querySelector: () => null, addEventListener: (t: string, f: () => void) => dlisteners[t] = f, dispatchEvent() {} },
    requestAnimationFrame: (f: () => void) => raf.push(f), setInterval() {}, Date, Math, Number,
    Event: SimpleEvent, MouseEvent: SimpleMouseEvent, WheelEvent: SimpleWheelEvent
};
ctx.window = ctx; ctx.addEventListener = (t: string, f: (ev?: { gamepad: { index: number; id: string } }) => void) => listeners[t] = f;
ctx.legendmod5 = { gamepadEnabled: true, gamepadDeadzone: 0.2 };
ctx.application = { split() { calls.push('split'); }, macroFeed(on: boolean) { calls.push('feed:' + on); } };
vm.createContext(ctx); vm.runInContext(hkSrc, ctx); vm.runInContext(src, ctx);
const pad = (i: number, a0 = false, b1 = false, x = 0, y = 0): PadMock => ({ index: i, id: 'p' + i, connected: true, buttons: [{ pressed: a0 }, { pressed: b1 }], axes: [x, y, 0, 0] });
const step = (): void => { const q = raf; raf = []; q.forEach(f => f()); };
let fail = 0; const check = (n: string, c: boolean, extra?: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || extra === undefined ? '' : '  [' + extra + ']')); if (!c) fail++; };

// 1 reconnect at same index
pads = [pad(0), pad(1, true)]; listeners.gamepadconnected({ gamepad: pads[0] }); step(); step();
calls = []; pads = [pad(0)]; listeners.gamepaddisconnected({ gamepad: { index: 1, id: 'p1' } }); step();
pads = [pad(0), pad(1, true)]; step();
check('reconnected pad: first press splits', calls.includes('split'));
// 2 joystick release and re-engage
pads = [pad(0, false, false, 1, 0)]; moves = []; step(); const n1 = moves.length;
pads = [pad(0)]; step(); pads = [pad(0, false, false, 1, 0)]; step();
check('stick re-engaged at same spot: moves again', n1 === 1 && moves.length === 2);
// 3 blur while feeding
pads = [pad(0, false, true)]; calls = []; step();
check('feed held: feeding', calls.includes('feed:true'));
focus = false; listeners.blur(); step();
check('blur: feed released and stays released', calls[calls.length - 1] === 'feed:false' && calls.filter(c => c === 'feed:true').length === 1);
focus = true; pads = [pad(0, true, true)]; calls = []; step();
check('refocus: held feed resumes', calls.includes('feed:true'));

interface GamepadApi {
    getMap(): Record<number, string>;
    defaultMap(): Record<number, string>;
    setButton(idx: number, cmd: string): boolean;
    setSuspended(s: boolean): void;
    _stickOffset(x: number, y: number, dz: number, curve: number): number[] | null;
    _buttonDown(btn: PadButton, idx: number, thr: number): boolean;
    _cleanConfig(cfg: unknown): { v: number; map: Record<number, string> };
    _cleanOpt(k: string, v: unknown): unknown;
    padIndex(name: string): number;
    keysOf(cmd: string): string[];
    bind(idx: number, cmd: string): string | null;
    free(cmd: string): void;
    commit(): boolean;
    restore(snap: Record<number, string>): void;
    resetMap(flag?: boolean): void;
    suggestDeadzone(v: unknown): number;
    setOpts(o: Record<string, unknown>): void;
    testRumble(p: PadMock): boolean;
}
interface PageState {
    raf: Array<() => void>;
    moves: Array<[number, number]>;
    wheels: number[];
    calls: string[];
    L: Record<string, (ev?: unknown) => void>;
    focus: boolean;
    pads: PadMock[];
    tick?: (() => void) | undefined;
    ev: Record<string, Array<(ev: unknown) => void>>;
    w: Record<string, unknown> & {
        legendmod5: Record<string, unknown>;
        document: { activeElement: unknown; querySelector?: () => unknown; [k: string]: unknown };
        hotkeysCommand: Record<string, { keyDown(): void; keyUp: (() => void) | null }>;
        legendmod6?: { setHotkey(k: string, id: string): void };
    };
    G: GamepadApi;
    store: Record<string, string>;
    step(): void;
    go(): void;
}
interface PageOpts {
    store?: Record<string, string>;
    full?: boolean;
    pads?: PadMock[];
    settings?: Record<string, unknown>;
}

// 4 customization: a fresh page per case (own storage, hotkeys and settings)
function page(o: PageOpts = {}, pre?: string): PageState {
    const st = o.store || {}, c: Omit<PageState, 'w' | 'G' | 'store' | 'step' | 'go'> & Partial<PageState> = { raf: [], moves: [], wheels: [], calls: [], L: {}, focus: true, pads: o.pads || [], ev: {} };
    const cv = { dispatchEvent(e: { type: string; clientX?: number; clientY?: number; deltaY?: number }) { if (e.type === 'mousemove') c.moves!.push([e.clientX!, e.clientY!]); if (e.type === 'wheel') c.wheels!.push(e.deltaY!); } };
    const w: PageState['w'] & Record<string, unknown> = {
        innerWidth: 1000, innerHeight: 800, navigator: { getGamepads: () => c.pads },
        document: { hidden: false, hasFocus: () => c.focus, activeElement: null, getElementById: (id: string) => id === 'canvas' ? cv : null, querySelector: () => null, addEventListener() {}, dispatchEvent() {} },
        localStorage: { getItem: (k: string) => Object.prototype.hasOwnProperty.call(st, k) ? st[k] : null, setItem(k: string, v: string) { if (o.full) throw new Error('QuotaExceededError'); st[k] = String(v); }, removeItem(k: string) { delete st[k]; } },
        requestAnimationFrame: (f: () => void) => c.raf!.push(f), setInterval(f: () => void) { c.tick = f; }, Date, Math, Number,
        Event: SimpleEvent, MouseEvent: SimpleMouseEvent, WheelEvent: SimpleWheelEvent,
        legendmod5: Object.assign({ gamepadEnabled: true, gamepadDeadzone: 0.2 }, o.settings || {}),
        hotkeysCommand: {},
        application: { split() { c.calls!.push('split'); }, doubleSplit() { c.calls!.push('doubleSplit'); }, macroFeed(on: boolean) { c.calls!.push('feed:' + on); }, saveSettings() { c.calls!.push('saved'); } },
        LMEvents: { on(n: string, f: (ev: unknown) => void) { (c.ev![n] = c.ev![n] || []).push(f); }, off(n: string, f: (ev: unknown) => void) { c.ev![n] = (c.ev![n] || []).filter(x => x !== f); } }
    };
    w.window = w; w.addEventListener = (t: string, f: (ev?: unknown) => void) => c.L![t] = f;
    vm.createContext(w); vm.runInContext(hkSrc, w);
    Object.assign(w.hotkeysCommand, {
        'hk-tripleSplit': { keyDown() { c.calls!.push('triple'); }, keyUp: null },
        'hk-hold': { keyDown() { c.calls!.push('hold:down'); }, keyUp() { c.calls!.push('hold:up'); } },
        'hk-macroFeed': { keyDown() { c.calls!.push('mf:down'); }, keyUp() { c.calls!.push('mf:up'); } }
    });
    if (pre) { vm.runInContext(pre, w); w.lmRenameOldHotkeys = vm.runInContext('lmRenameOldHotkeys', w); }
    vm.runInContext(src, w);
    c.w = w; c.G = w.LMGamepad as GamepadApi; c.store = st;
    c.step = () => { const q = c.raf!; c.raf = []; q.forEach(f => f()); };
    c.go = () => { c.L!.gamepadconnected({ gamepad: c.pads![0] }); c.step!(); };
    return c as PageState;
}
// buttons: index -> true (digital) or a number (analog value); axes [lx,ly,rx,ry]
const gp = (btn: Record<number, boolean | number> = {}, axes = [0, 0, 0, 0]): PadMock => {
    const b: PadButton[] = [];
    for (let i = 0; i < 16; i++) { const v = btn[i]; b.push(typeof v === 'number' ? { pressed: v > 0.1, value: v } : { pressed: !!v, value: v ? 1 : 0 }); }
    return { index: 0, id: 'pad', connected: true, mapping: 'standard', buttons: b, axes };
};
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
{
    const c = page();
    check('defaults: the old fixed map, as hotkey commands', same(c.G.getMap(), { 0: 'hk-split', 1: 'hk-macroFeed', 2: 'hk-doubleSplit', 3: 'hk-quickResp', 4: 'hk-multiboxswap', 5: 'hk-split16', 6: 'none', 7: 'none', 8: 'none', 9: 'menu', 10: 'none', 11: 'none', 12: 'none', 13: 'none', 14: 'none', 15: 'none' }));
    c.pads = [gp({ 0: true })]; c.go(); c.step();
    check('defaults: A splits once while held', c.calls.filter(x => x === 'split').length === 1);
    check('defaults: nothing written to storage', !('lmGamepad' in c.store));
}
{
    const c = page();
    check('mapping: X to a hotkey', c.G.setButton(2, 'hk-tripleSplit') === true);
    check('mapping: bad action or button refused', c.G.setButton(2, '<img>') === false && c.G.setButton(16, 'none') === false && c.G.setButton(1.5, 'none') === false);
    c.G.setButton(0, 'none');
    c.pads = [gp({ 0: true, 2: true })]; c.go(); c.step();
    check('mapping: X runs its hotkey keyDown, not double split', c.calls.includes('triple') && !c.calls.includes('doubleSplit'));
    check('mapping: A set to none does nothing', !c.calls.includes('split'));
    check('mapping: stored', JSON.parse(c.store.lmGamepad).map[2] === 'hk-tripleSplit');
    const c2 = page({ store: c.store });
    check('mapping: survives a reload', c2.G.getMap()[2] === 'hk-tripleSplit' && c2.G.getMap()[0] === 'none');
}
{
    const c = page(); c.G.setButton(3, 'hk-hold'); c.G.setButton(4, 'hk-hold');
    const n = (x: string) => c.calls.filter(y => y === x).length;
    c.pads = [gp({ 3: true })]; c.go(); c.step(); c.step();
    check('hold: keyDown once while held', n('hold:down') === 1 && n('hold:up') === 0);
    c.pads = [gp({ 3: true, 4: true })]; c.step(); c.pads = [gp({ 4: true })]; c.step();
    check('hold: two buttons on one hotkey stay down until both are up', n('hold:up') === 0);
    c.pads = [gp()]; c.step();
    check('hold: keyUp on release', n('hold:up') === 1);
    c.pads = [gp({ 3: true })]; c.step(); c.focus = false; c.L.blur(); c.step();
    check('hold: released on blur', n('hold:up') === 2);
    c.focus = true; c.step();
    check('hold: back down on refocus while still held', n('hold:down') === 3);
    c.G.setSuspended(true); c.step();
    check('hold: window open (suspended) releases it', n('hold:up') === 3);
    c.pads = [gp({ 0: true })]; c.step();
    check('suspended: A does not split', !c.calls.includes('split'));
    c.G.setSuspended(false); c.step();
    check('suspended: a press held from the window does not fire on close', !c.calls.includes('split'));
    c.G.setButton(1, 'hk-macroFeed'); c.pads = [gp({ 1: true })]; c.step(); c.pads = [gp()]; c.step();
    check('hold: hk-macroFeed on a button is held, then released', c.calls.join().indexOf('mf:down,mf:up') >= 0 && !c.calls.includes('feed:true'));
    /* the pad unplugged while a hold button is down: released (no pad left stops the loop) */
    c.pads = [gp({ 3: true })]; c.step(); const u0 = n('hold:up'); c.pads = []; c.step();
    check('hold: the pad unplugged while held releases it', n('hold:down') === 4 && n('hold:up') === u0 + 1);
}
{
    const c = page({ settings: { gamepadInvertX: true, gamepadInvertY: true } });
    c.pads = [gp({}, [1, 0.5, 0, 0])]; c.go();
    const p = c.moves[c.moves.length - 1];
    check('invert: X and Y mirrored around the centre', !!p && p[0] < 500 && p[1] < 400);
    const d = page(); d.pads = [gp({}, [1, 0.5, 0, 0])]; d.go(); const q = d.moves[d.moves.length - 1];
    check('invert off: same distance, other side', !!q && Math.abs((q[0] - 500) + (p[0] - 500)) < 1e-6 && Math.abs((q[1] - 400) + (p[1] - 400)) < 1e-6);
    const r = page({ settings: { gamepadMoveRange: 0.9 } }); r.pads = [gp({}, [1, 0, 0, 0])]; r.go();
    check('move range: full tilt at 0.9 of the screen height', Math.abs(r.moves[0][0] - (500 + 800 * 0.9)) < 1e-6);
    const e = page(); e.pads = [gp({}, [1, 0, 0, 0])]; e.go();
    check('move range default: full tilt at 0.45 as before', Math.abs(e.moves[0][0] - (500 + 800 * 0.45)) < 1e-6);
    const lin = d.G._stickOffset(0.6, 0, 0.2, 1)![0], cur = d.G._stickOffset(0.6, 0, 0.2, 2)![0];
    check('curve: above 1 a half tilt moves less', Math.abs(lin - 0.5) < 1e-9 && Math.abs(cur - 0.25) < 1e-9);
    check('dead zone: inside gives nothing', d.G._stickOffset(0.1, 0.1, 0.2, 1) === null);
}
{
    const z = page({ settings: { gamepadInvertZoom: true, gamepadZoomSens: 2 } }); z.pads = [gp({}, [0, 0, 0, 1])]; z.go();
    const y = page(); y.pads = [gp({}, [0, 0, 0, 1])]; y.go();
    check('zoom: default 24 per step', y.wheels[0] === 24);
    check('zoom: inverted and twice as fast', z.wheels[0] === -48);
}
{
    const c = page(); c.G.setButton(6, 'hk-tripleSplit');
    const n = () => c.calls.filter(x => x === 'triple').length;
    c.pads = [gp({ 6: 0.3 })]; c.go(); c.step();
    check('trigger: 0.3 is below the default 0.5', n() === 0);
    c.pads = [gp({ 6: 0.6 })]; c.step();
    check('trigger: 0.6 presses', n() === 1);
    c.pads = [gp()]; c.step(); c.w.legendmod5.gamepadTrigger = 0.25; c.pads = [gp({ 6: 0.3 })]; c.step();
    check('trigger: threshold 0.25 presses at 0.3', n() === 2);
    check('trigger: digital trigger (pressed, value 0) counts', c.G._buttonDown({ pressed: true, value: 0 }, 6, 0.9) === true);
    check('trigger: other buttons ignore the threshold', c.G._buttonDown({ pressed: true, value: 0.3 }, 0, 0.9) === true);
}
{
    const G = page().G;
    const bad = G._cleanConfig({ map: { 0: '<script>', 1: 5, 2: 'hk-a b', 3: 'hk-ok', 4: 'none', 99: 'split' }, profiles: [{ name: 'My pad', map: { 0: 'menu' } }] });
    check('validate: bad map entries keep their default', bad.map[0] === 'hk-split' && bad.map[1] === 'hk-macroFeed' && bad.map[2] === 'hk-doubleSplit' && bad.map[3] === 'hk-ok' && bad.map[4] === 'none' && !(99 in bad.map));
    check('validate: the named setups of older versions are not kept (settings profiles are removed)', !('profiles' in bad) && Object.keys(bad).join() === 'v,map');
    check('validate: not an object gives the defaults', same(G._cleanConfig('x').map, G.defaultMap()) && same(G._cleanConfig([1]).map, G.defaultMap()));
    check('validate: NaN / Infinity refused', G._cleanOpt('gamepadZoomSens', NaN) === undefined && G._cleanOpt('gamepadZoomSens', Infinity) === undefined);
    const broken = page({ store: { lmGamepad: '{not json' } });
    check('validate: broken JSON in storage gives the defaults', same(broken.G.getMap(), G.defaultMap()));
}
/* no named setups any more: the old list in storage is deleted once at the load, the buttons in use stay */
{
    const c = page();
    check('profiles: no named-profile functions here', ['profiles', 'saveProfile', 'loadProfile', 'deleteProfile', 'release', '_reload', '_dropLegacy', '_cleanProfile'].every(k => !(k in c.G)));
    c.G.setButton(0, 'hk-tripleSplit');
    const s2 = JSON.parse(c.store.lmGamepad);
    check('profiles: a save stores the buttons only', s2.v === 1 && s2.map[0] === 'hk-tripleSplit' && !('profiles' in s2));
    const o = { store: { lmGamepad: JSON.stringify({ v: 1, map: { 0: 'hk-tripleSplit' }, profiles: [{ name: 'Phone', map: { 0: 'hk-split' } }] }) } };
    const old = page(o);
    const s3 = JSON.parse(o.store.lmGamepad);
    check('profiles: an old list is deleted at the load, the buttons in use stay', !('profiles' in s3) && s3.map[0] === 'hk-tripleSplit' && old.G.getMap()[0] === 'hk-tripleSplit');
    const of = { full: true, store: { lmGamepad: JSON.stringify({ v: 1, map: { 0: 'hk-tripleSplit' }, profiles: [{ name: 'Phone', map: { 0: 'hk-split' } }] }) } };
    const full = page(of);
    check('profiles: storage full at the load: no error, the stored buttons are in use', full.G.getMap()[0] === 'hk-tripleSplit');
}
/* the button map is part of the Hotkeys window (merged from the Gamepad window's Buttons tab) */
{
    const old = page({ store: { lmGamepad: JSON.stringify({ v: 1, map: { 0: 'split', 1: 'feed', 2: 'doubleSplit', 3: 'respawn', 4: 'multiboxSwap', 5: 'split16', 6: 'hk-tripleSplit', 9: 'menu', 10: 'none' } }) } });
    check('merge: old own actions are read as their hotkey commands', same(old.G.getMap(), { 0: 'hk-split', 1: 'hk-macroFeed', 2: 'hk-doubleSplit', 3: 'hk-quickResp', 4: 'hk-multiboxswap', 5: 'hk-split16', 6: 'hk-tripleSplit', 7: 'none', 8: 'none', 9: 'menu', 10: 'none', 11: 'none', 12: 'none', 13: 'none', 14: 'none', 15: 'none' }));
    check('merge: nothing written until a change', JSON.parse(old.store.lmGamepad).map[0] === 'split');
    old.pads = [gp({ 1: true })]; old.go(); old.step(); old.pads = [gp()]; old.step();
    check('merge: an old feed button holds macro feed', old.calls.join().indexOf('mf:down,mf:up') >= 0);
    check('merge: key names', old.G.padIndex('PAD A') === 0 && old.G.padIndex('PAD START') === 9 && old.G.padIndex('PAD RIGHT') === 15 && old.G.padIndex('PAD Z') === -1 && old.G.padIndex('A') === -1 && same(old.G.keysOf('hk-split'), ['PAD A']));
}
{ /* removed or merged commands on a button: the core's rule, as for the keys */
    const c = page({ store: { lmGamepad: JSON.stringify({ v: 1, map: { 0: 'hk-lmProfileNext', 1: 'hk-zoomRecall2', 9: 'hk-lmProfileUndo', 3: 'hk-tripleSplit' } }) } }, renameSrc);
    const m = c.G.getMap();
    check('merge: a removed command frees its button (Start: the menu again)', m[0] === 'none' && m[9] === 'menu' && m[1] === 'hk-zoom2' && m[3] === 'hk-tripleSplit');
}
{ /* removed or merged commands on a button; Full Map, radial menu / in-game spectator camera / comm1-30 stay */
    const c = page({ store: { lmGamepad: JSON.stringify({ v: 1, map: { 0: 'hk-showSpectator', 1: 'hk-quitGame', 2: 'hk-setTargeting', 4: 'hk-director', 5: 'hk-comm31', 9: 'hk-showIngameSpectator', 6: 'hk-radialMenu', 7: 'hk-ingameSpectatorMode', 8: 'hk-comm30' } }) } }, renameSrc);
    const m = c.G.getMap();
    check('merge: buttons on removed hotkeys free, kept ones (including Full Map) stay', m[0] === 'hk-showSpectator' && m[1] === 'none' && m[2] === 'none' && m[4] === 'none' && m[5] === 'none' && m[9] === 'menu' && m[6] === 'hk-radialMenu' && m[7] === 'hk-ingameSpectatorMode' && m[8] === 'hk-comm30');
}
{
    const c = page(); const G = c.G;
    const snap = G.getMap();
    check('hotkeys window: a button on a command, its other button freed, what it ran before returned', G.bind(2, 'hk-split') === 'hk-doubleSplit' && G.getMap()[2] === 'hk-split' && G.getMap()[0] === 'none');
    check('hotkeys window: only in memory until Save', !('lmGamepad' in c.store));
    check('hotkeys window: bad button or command refused', G.bind(16, 'hk-split') === null && G.bind(1.5, 'hk-split') === null && G.bind(0, '<b>') === null && G.bind(0, 'menu') === null);
    G.bind(9, 'hk-tripleSplit'); G.free('hk-tripleSplit');
    check('hotkeys window: DEL frees a command; Start opens the menu again', G.getMap()[9] === 'menu');
    check('hotkeys window: Save stores the buttons', G.commit() === true && JSON.parse(c.store.lmGamepad).map[2] === 'hk-split');
    G.restore(snap);
    check('hotkeys window: Close puts the buttons back', same(G.getMap(), snap) && JSON.parse(c.store.lmGamepad).map[0] === 'hk-split');
    G.bind(0, 'hk-tripleSplit'); G.resetMap(true);
    check('hotkeys window: Restore gives the default buttons (kept by Save)', same(G.getMap(), G.defaultMap()) && JSON.parse(c.store.lmGamepad).map[0] === 'hk-split');
}
{ /* a key field of the Hotkeys window has the focus: a pressed button is bound, not run */
    const c = page(); const bound: string[] = [];
    const field = { tagName: 'INPUT', id: 'hk-feed', classList: { contains: (k: string) => k === 'custom-key-in' }, closest: (q: string) => q === '#hotkeys' ? {} : null };
    c.w.legendmod6 = { setHotkey: (k, id) => bound.push(k + '>' + id) };
    c.w.document.activeElement = field;
    c.pads = [gp({ 0: true })]; c.go(); c.step();
    check('hotkeys field: the pressed button is bound to the field command, once while held', same(bound, ['PAD A>hk-feed']) && !c.calls.includes('split'));
    c.pads = [gp({ 0: true, 9: true })]; c.step();
    check('hotkeys field: Start is bound too, not the menu', same(bound, ['PAD A>hk-feed', 'PAD START>hk-feed']));
    c.w.document.activeElement = null; c.pads = [gp()]; c.step(); c.pads = [gp({ 0: true })]; c.step();
    check('hotkeys field: without the focus the button runs its command again', c.calls.includes('split'));
}
{
    const G = page().G;
    check('calibration: suggested dead zone', G.suggestDeadzone(0) === 0.05 && G.suggestDeadzone(0.06) === 0.11 && G.suggestDeadzone(0.071) === 0.13 && G.suggestDeadzone(0.9) === 0.5 && G.suggestDeadzone('x') === 0.05);
}
{
    const c = page(); const rum: number[] = []; const p = gp({ 0: true }); p.vibrationActuator = { playEffect(_t, o) { rum.push(o.duration); return Promise.resolve(); } };
    c.pads = [p]; c.go();
    check('vibration off: no rumble on split, no death listener', c.calls.includes('split') && rum.length === 0 && !(c.ev.playerDied || []).length);
    c.G.setOpts({ gamepadVibrate: true });
    check('vibration on: listens to the deaths of all players (playerDied), not the main-only death', (c.ev.playerDied || []).length === 1 && !(c.ev.death || []).length);
    c.pads = [gp()]; c.step(); const q = gp({ 0: true }); q.vibrationActuator = p.vibrationActuator; c.pads = [q]; c.step();
    check('vibration on: rumble on split', rum.length === 1);
    c.ev.playerDied[0]({ slot: 1, role: 'main', active: true, scope: 'all' });
    check('vibration on: rumble on the death of the player you control', rum.length === 2 && rum[1] === 300);
    /* multibox: the main player dies in the background while you steer a living unit: no rumble;
     * the unit you control dies: rumble; a background unit dies as the last of your players: rumble */
    c.ev.playerDied[0]({ slot: 1, role: 'main', active: false, scope: 'unit' });
    check('vibration on: no rumble when a background player dies while you steer another one', rum.length === 2);
    c.ev.playerDied[0]({ slot: 3, role: 'unit', active: true, scope: 'unit' });
    check('vibration on: rumble when the unit you control dies (P3)', rum.length === 3);
    c.ev.playerDied[0]({ slot: 2, role: 'unit', active: false, scope: 'all' });
    check('vibration on: rumble at the game over (the last player, not controlled)', rum.length === 4);
    c.G.setOpts({ gamepadVibrate: false });
    check('vibration off again: death listener removed', !(c.ev.playerDied || []).length);
    check('test button rumbles with the option off', c.G.testRumble(q) === true && rum.length === 5);
}
/* always on: the old gamepadEnabled option is ignored, nothing polls while no pad is connected */
{
    const c = page({ settings: { gamepadEnabled: false } });
    check('always on: no timer and no frame loop without a pad', c.tick === undefined && c.raf.length === 0);
    c.pads = [gp({ 0: true })]; c.go();
    check('always on: a pad that connects works with gamepadEnabled false (old profile)', c.calls.includes('split'));
    c.pads = []; c.step();
    check('always on: the frame loop ends when the pad is gone', c.raf.length === 0);
    c.pads = [gp()]; c.L.gamepadconnected({ gamepad: c.pads[0] }); c.step(); c.pads = [gp({ 0: true })]; c.step();
    check('always on: a pad connected again works again', c.calls.filter(x => x === 'split').length === 2);
}
{
    const c = page({ pads: [gp()] });
    check('always on: a pad connected before the file loaded is read', c.raf.length === 1 && c.tick === undefined);
}
/* Y runs hk-quickResp as its key does (the real command and core quickResp): with Quick respawn off
 * nothing happens, also with a dead multibox unit or in the menu (the pad had its own Play / unit
 * respawn there before) */
{
    const cutFn = (s: string, h: string): string | null => { const i = s.indexOf(h); if (i < 0) return null; let d = 0; for (let k = s.indexOf('{', i); k < s.length; k++) { if (s[k] === '{') d++; else if (s[k] === '}' && !--d) return s.slice(i, k + 1); } return null; };
    const qr = cutFn(v4.replace(/\r\n/g, '\n'), '        quickResp() {');
    const c = page(); const u = { number: 4, player: true, active: false, alive: false, respawn() { c.calls.push('unit-respawn'); } };
    c.w.legendmod = { play: true }; c.w.spects = [{ number: 1, player: false }, u]; c.w.multiboxPlayerEnabled = 4;
    c.w.getActiveSpect = (n: number) => (c.w.spects as Array<{ number: number }>).find(s => s.number === n) || null; c.w.defaultmapsettings = { quickResp: false };
    c.w.document.querySelector = () => ({ offsetWidth: 1, click() { c.calls.push('play-click'); } });
    vm.runInContext('Object.assign(application,{' + qr + ',hideMenu(){window.lmCalls.push("hide")},gameServerConnect(){window.lmCalls.push("reconnect")}});', Object.assign(c.w, { lmCalls: c.calls }));
    c.pads = [gp({ 3: true })]; c.go(); c.step();
    (c.w.legendmod as { play: boolean }).play = false; c.pads = [gp()]; c.step(); c.pads = [gp({ 3: true })]; c.step();
    const padCalls = c.calls.join(); c.calls.length = 0; c.w.hotkeysCommand['hk-quickResp'].keyDown();
    check('Y with quick respawn off: nothing (no unit respawn, no Play click), the same as its key', padCalls === '' && c.calls.join() === '', padCalls);
}
/* Y with quick respawn on runs the real application.quickResp: with multibox units open only the dead
 * unit you control respawns; the main socket is not reconnected (that closed every unit) */
{
    const cutFn = (s: string, h: string): string | null => { const i = s.indexOf(h); if (i < 0) return null; let d = 0; for (let k = s.indexOf('{', i); k < s.length; k++) { if (s[k] === '{') d++; else if (s[k] === '}' && !--d) return s.slice(i, k + 1); } return null; };
    const parts = ['function getActiveSpect(', 'function lmActiveUnit(', '        quickResp() {'].map(h => cutFn(v4.replace(/\r\n/g, '\n'), h));
    parts.push(['        _lmPlayButton(sel) {', '        _lmTriggerMenuPlay() {', '        _lmQuickAudit(r, outcome, detail) {', '        _lmQuickValid(r) {', '        _lmQuickAlive(r) {', '        _lmQuickReady(r) {', '        _lmQuickDispatchPlayOnce(r) {', '        _lmQuickFinish(r, result, why) {', '        _lmQuickStart(r) {', '        _lmQuickPump(r) {', '        _lmQuickCancel(why) {', '        _lmQuickWake(conn) {', '        _lmQuickOnConnect(conn, seq, url) {', '        _lmQuickOnSocket(conn, seq, sock) {', '        _lmQuickNotifySpawn(conn) {'].map(h => cutFn(v4.replace(/\r\n/g, '\n'), h)).join(',\n'));
    if (parts.some(p => !p)) check('Y: quick respawn code found', false);
    else {
        const c = page({ settings: { quickResp: true } }); const u = { number: 4, player: true, active: false, socket: {}, playerCellIDs: [] as number[], respawn() { c.calls.push('unit-respawn'); } };
        c.w.legendmod = { play: true, socket: {} }; c.w.spects = [u]; c.w.multiboxPlayerEnabled = 4; c.w.defaultmapsettings = { quickResp: true };
        vm.runInContext('var spects=window.spects;' + parts[0] + '\n' + parts[1] + '\nvar ogario=window.legendmod;Object.assign(application,{' + parts[2] + ',' + parts[3] +
            ',hideMenu(){},gameServerConnect(){window.lmCalls.push("reconnect");}});', Object.assign(c.w, { lmCalls: c.calls }));
        c.pads = [gp({ 3: true })]; c.go(); c.step();
        check('Y with quick respawn on, units open: only the dead unit you control respawns, no reconnect', c.calls.join().indexOf('unit-respawn') >= 0 && c.calls.indexOf('reconnect') < 0 && (c.w.spects as unknown[]).length === 1, c.calls.join());
    }
}
/* decision 8: the pad while the main player (P1) is dead or spectating, with the real hotkey commands
 * and the real actions (developers/tests/lib/mbaction.js): a button sends the living multibox unit
 * you selected exactly what it sends P1 while P1 plays; a selected unit that is dead or on a closed
 * socket gets nothing (nor P1); the open menu blocks the pad as before */
{
    const { world } = mbaction; const W = world({ v4 });
    if (W.missing) check('action code found', false); else {
        const c = W.ctx as Record<string, unknown> & { _menu?: boolean; LMGamepad?: GamepadApi };
        const L: Record<string, (ev?: unknown) => void> = {}; let now: PadMock[] = [];
        const ov = { style: { get display() { return c._menu ? '' : 'none'; } }, get offsetParent() { return c._menu ? {} : null; }, get offsetHeight() { return c._menu ? 100 : 0; } };
        Object.assign(c, {
            innerWidth: 1000, innerHeight: 800, navigator: { getGamepads: () => now },
            document: { hidden: false, hasFocus: () => true, activeElement: null, getElementById: (id: string) => id === 'overlays' ? ov : id === 'canvas' ? { dispatchEvent() {} } : null, querySelector: () => null, addEventListener() {}, dispatchEvent() {} },
            legendmod5: { gamepadEnabled: true, gamepadDeadzone: 0.2 }, setInterval() {}, Event: SimpleEvent, MouseEvent: SimpleMouseEvent, WheelEvent: SimpleWheelEvent,
            addEventListener: (t: string, f: (ev?: unknown) => void) => { L[t] = f; }
        });
        vm.runInContext(hkSrc, c); vm.runInContext(src, c);
        now = [gp()]; L.gamepadconnected({ gamepad: now[0] }); W.advance(32);
        const cmds = ['hk-split', 'hk-doubleSplit', 'hk-tripleSplit', 'hk-split16', 'hk-popSplit', 'hk-crazyDoubleSplit', 'hk-feed', 'hk-macroFeed', 'hk-macroFeedPerm', 'hk-lineSplit'];
        /* A pressed (held 100 ms for macro feed; the permanent feed pressed again 100 ms later to stop it) */
        const press = (cmd: string) => {
            c.LMGamepad!.setButton(0, cmd); now = [gp({ 0: true })]; W.advance(cmd === 'hk-macroFeed' ? 100 : 32); now = [gp()]; W.advance(32);
            if (cmd === 'hk-macroFeedPerm') { W.advance(68); now = [gp({ 0: true })]; W.advance(32); now = [gp()]; W.advance(32); } W.advance(2000);
        };
        for (const cmd of cmds) {
            W.state({ main: 'alive', focus: 0 }); press(cmd); const ref = W.kinds('main');
            const got = (['dead', 'spectating'] as const).map(m => { W.state({ main: m, focus: 2 }); press(cmd); return W.kinds('u2') === ref && W.count('main') === 0; });
            const none = (['dead', 'stale'] as const).map(u => { W.state({ main: 'dead', unit: u, focus: 2 }); press(cmd); return W.log.length === 0; });
            check('pad ' + cmd + ', P1 dead / spectating, living P2 selected: P2 gets what P1 gets; P2 dead / closed socket: nothing', ref.length > 0 && got.every(Boolean) && none.every(Boolean));
        }
        W.state({ main: 'dead', focus: 2 }); c._menu = true; press('hk-split');
        check('pad with the menu open: nothing, also for a living P2', W.log.length === 0);
    }
}
/* "View on middle of the players (when close)": the camera (screen centre) is between P1 and P2, so the
 * stick is pushed around the player you control on screen (the core's lmPlayerPoint), not the window
 * centre: half right went left of P2, full up went up-left */
{
    const hud = _lmReadSource('LMexpress/engine/core/multibox/mb-camera-hud.js').replace(/\r\n/g, '\n'), a = hud.indexOf('function lmPlayerPoint(');
    const pre = 'function getActiveSpect(n){for(var i=0;i<spects.length;i++)if(spects[i].number===n)return spects[i];return null;}\n' + (a < 0 ? '' : hud.slice(a, hud.indexOf('window.lmPlayerPoint = lmPlayerPoint;', a)) + 'window.lmPlayerPoint=lmPlayerPoint;');
    const c = page();
    Object.assign(c.w, {
        spects: [{ number: 1, player: true, playerCellIDs: [7], playerX: 1200, playerY: 0, playerMass: 100 }], multiboxPlayerEnabled: 1, drawRender: { camX: 600, camY: 0 },
        legendmod: { play: true, playerCells: [{}], viewXTrue: 0, viewYTrue: 0, playerX: 600, playerY: 0, viewScale: 0.5, canvasWidth: 1000, canvasHeight: 800 }
    });
    vm.runInContext(pre, c.w);
    /* P2 on screen: (1200 - 600) * 0.5 + 500 = 800, 400 */
    const at = (x: number, y: number) => { c.pads = [gp({}, [0, 0, 0, 0])]; c.step(); c.pads = [gp({}, [x, y, 0, 0])]; c.step(); return c.moves[c.moves.length - 1]; };
    c.pads = [gp()]; c.go();
    const ang = (m: [number, number]) => Math.round(Math.atan2(m[1] - 400, m[0] - 800) * 180 / Math.PI);
    const r = at(0.5, 0), u = at(0, -1), l = at(-1, 0);
    check('stick with the camera between P1 and P2, P2 controlled: half right steers P2 right, full up up, full left left (' + [r, u, l].map(m => m && m.join(',')).join(' / ') + ')',
        !!(r && u && l) && ang(r) === 0 && ang(u) === -90 && Math.abs(ang(l)) === 180);
    c.w.multiboxPlayerEnabled = 0; const p1 = at(0, -1);
    check('the same with P1 controlled: full up steers P1 up, around P1 on screen ((0 - 600) * 0.5 + 500 = 200; got ' + (p1 && p1.join(',')) + ')', !!p1 && Math.round(Math.atan2(p1[1] - 400, p1[0] - 200) * 180 / Math.PI) === -90);
}
/* the Gamepad window lies above every window: it sets _lmEscTop before it is added (as the HUD editor
 * and Discover), so a window under it leaves the Esc to it (winstack.js escFor; one Esc closed both) */
{
    const ui = _lmReadSource(_lmResolvePath('ogario/modules/gamepad-ui.js')).replace(/\r\n/g, '\n');
    const o = ui.indexOf('\n    function open() {'), add = ui.indexOf('document.body.appendChild(modal);', o);
    check('Gamepad window: _lmEscTop set on the window before it is added', o > 0 && add > o && /modal\._lmEscTop = true;/.test(ui.slice(o, add)));
}
/* PERF-12: a frame makes no garbage (reused holdWanted, pad list and per-pad button rows; no key strings
 * or split): 200k frames with two pads, B held on pad 0, give no minor GC */
async function gcRun(): Promise<void> {
    const c = page();
    const p0 = gp({ 1: true }), p1 = gp(); p1.index = 1; p1.id = 'pad1';
    const both = [p0, p1], only0 = [p0];
    let next: () => void = () => {};
    c.w.requestAnimationFrame = (f: () => void) => { next = f; };
    c.pads = both; c.go();
    for (let i = 0; i < 20000; i++) next();
    v8.setFlagsFromString('--expose-gc'); const gc: () => void = vm.runInNewContext('gc'); gc();
    const kindOf = (d: unknown): number => typeof d === 'object' && d !== null && 'kind' in d ? Number(d.kind) : -1;
    let minor = 0;
    const obs = new perfHooks.PerformanceObserver(list => {
        for (const e of list.getEntries()) if (kindOf('detail' in e ? e.detail : undefined) === perfHooks.constants.NODE_PERFORMANCE_GC_MINOR) minor++;
    });
    obs.observe({ entryTypes: ['gc'] });
    for (let i = 0; i < 200000; i++) next();
    await new Promise(r => setTimeout(r, 30));
    obs.disconnect();
    check('200k gamepad frames: 0 minor GCs (' + minor + ')', minor === 0);
    check('B held through the run: one macro feed down, no up', c.calls.filter(x => x === 'mf:down').length === 1 && !c.calls.includes('mf:up'));
    /* pad 1 gone for a frame and back with A down: its first press fires (the stale row is dropped) */
    c.calls = []; c.pads = only0; next(); p1.buttons[0] = { pressed: true, value: 1 }; c.pads = both; next();
    check('a pad gone for one frame and back: its first press splits', c.calls.includes('split'));
}
gcRun().then(() => { console.log(fail ? fail + ' failed' : 'all gamepad checks passed'); process.exit(fail ? 1 : 0); });
