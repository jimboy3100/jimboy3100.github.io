/* Scan Trick with the real code of ogario/ogario.v4.js: it is only its key (hk-scanTrick), with
 * no settings. While the key is held the aim goes 10,000,000 world units from the cell toward
 * the cursor at the exact angle, snapped to 16 directions while LMB is held too; letting the
 * key go (or the window losing focus) gives the real cursor back at once.
 * node developers/tests/scantrick.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import vm = require('vm');
import path = require('path');
const { readSource: _lmReadSource } = sourcePaths;

const root = path.join(__dirname, '..', '..');
const main = _lmReadSource('ogario/ogario.v4.js');
const cut = (a: string, b: string): string => { const i = main.indexOf(a), j = main.indexOf(b, i); if (i < 0 || j < 0) throw new Error('not found in ogario.v4.js: ' + a); return main.slice(i, j); };
let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

interface ScanLM {
  lineSplitActive: boolean;
  scanTrickHeld: boolean;
  scanTrickLMB: boolean;
  scanTrickActive: boolean;
  scanTrickSnapped?: boolean;
  scanTrickAngle: number;
  scanTrickRevision: number;
  canvasWidth: number; canvasHeight: number; viewScale: number; viewX: number; viewY: number;
  play: boolean; playerCells: unknown[]; playerX: number; playerY: number;
  clientX: number; clientY: number; cursorX: number; cursorY: number;
  lineSplitTarget?: { x: number; y: number } | null;
  lineSplitSeq?: number;
  lineSplitUnit?: number;
  _unit?: number;
  _cells?: Record<number, unknown>;
  getLineSplitUnitNumber?: () => number;
  getLineSplitCell?: (n: number) => unknown;
  sendPosition?: () => void;
  updateLineSplitStatus?: () => void;
  stopLineSplit?: () => void;
  getCursorPosition(): void;
  setScanTrickHeld(v: boolean): void;
  setScanTrickLMB(v: boolean): void;
  releaseScanTrickInput(): void;
}

const ctx = { Math, Number, Object, console, defaultmapsettings: {}, window: {} };
vm.createContext(ctx);
const LM = vm.runInContext('({\n' +
  cut('        SCAN_TRICK_DIRECTIONS:', '        getScanTrickDirection() {') +
  cut('        getCursorPosition() {', '        getLineSplitSettings() {') +
  '\n})', ctx) as ScanLM;
Object.assign(LM, {
  lineSplitActive: false, scanTrickHeld: false, scanTrickLMB: false, scanTrickActive: false, scanTrickAngle: 0, scanTrickRevision: 0,
  canvasWidth: 1000, canvasHeight: 600, viewScale: 0.5, viewX: 100, viewY: -200,
  play: true, playerCells: [{}], playerX: 150, playerY: -180
});
const at = (cx: number, cy: number): void => { LM.clientX = cx; LM.clientY = cy; LM.getCursorPosition(); };
const near = (a: number, b: number, eps?: number): boolean => Math.abs(a - b) <= (eps || 1e-6);
const D = 10000000;

at(800, 300);
check('key not held: the real cursor', near(LM.cursorX, 300 / 0.5 + 100) && near(LM.cursorY, -200) && !LM.scanTrickActive);

LM.setScanTrickHeld(true);
check('key held: 10,000,000 units from the cell straight toward the cursor (right)', near(LM.cursorX, 150 + D) && near(LM.cursorY, -180) && LM.scanTrickActive && !LM.scanTrickSnapped);
/* screen offset (200, 130) from the centre: about 33.0 degrees, not a multiple of 22.5 */
at(700, 430);
const exact = Math.atan2(130, 200);
check('key held: the exact angle (no snapping without LMB)', near(Math.atan2(LM.cursorY - LM.playerY, LM.cursorX - LM.playerX), exact, 1e-9) &&
  near(Math.hypot(LM.cursorX - LM.playerX, LM.cursorY - LM.playerY), D, 1e-3));
LM.setScanTrickLMB(true);
const step = Math.PI * 2 / 16;
check('key and LMB held: snapped to the nearest of 16 directions (22.5 degrees)', !!LM.scanTrickSnapped &&
  near(Math.atan2(LM.cursorY - LM.playerY, LM.cursorX - LM.playerX), Math.round(exact / step) * step, 1e-9) &&
  near(Math.hypot(LM.cursorX - LM.playerX, LM.cursorY - LM.playerY), D, 1e-3));
LM.setScanTrickLMB(false);
check('LMB let go: back to the exact angle', !LM.scanTrickSnapped && near(Math.atan2(LM.cursorY - LM.playerY, LM.cursorX - LM.playerX), exact, 1e-9));

/* the packet value (mirrored maps send mapMax + mapMin - x) stays far inside signed Int32
 * for every direction, with the cell at a corner of a map with a large offset */
let worst = 0;
LM.playerX = 50000; LM.playerY = -50000;
for (let i = 0; i < 64; i++) {
  const a = i / 64 * Math.PI * 2;
  at(500 + Math.cos(a) * 200, 300 + Math.sin(a) * 200);
  [LM.cursorX, LM.cursorY, 100000 - LM.cursorX, 100000 - LM.cursorY].forEach(v => { worst = Math.max(worst, Math.abs(v)); });
}
check('packet coordinates fit a signed Int32 with room to spare (' + Math.round(worst) + ')', worst < 2147483647 / 100);
LM.playerX = 150; LM.playerY = -180;

LM.setScanTrickHeld(false);
at(800, 300);
check('key let go: the real cursor at once', near(LM.cursorX, 700) && near(LM.cursorY, -200) && !LM.scanTrickActive);

LM.setScanTrickHeld(true); LM.setScanTrickLMB(true);
LM.releaseScanTrickInput();
check('window loses focus: key and LMB released, real cursor back', !LM.scanTrickHeld && !LM.scanTrickLMB && !LM.scanTrickActive && near(LM.cursorX, 700));

/* a death or a multibox switch with the key held: the hold is the key, so it stays until the key
 * is let go (no new press needed after the respawn); the far aim goes from the view meanwhile */
LM.setScanTrickHeld(true); at(800, 300);
LM.play = false; LM.playerCells = [];
at(800, 300);
check('died with the key held: the hold stays, the far aim goes from the view centre', LM.scanTrickHeld && LM.scanTrickActive && near(LM.cursorX, 100 + D) && near(LM.cursorY, -200));
LM.play = true; LM.playerCells = [{}];
at(800, 300);
check('respawned with the key still held: from the cell again, no second press', LM.scanTrickHeld && near(LM.cursorX, 150 + D) && near(LM.cursorY, -180));
LM.setScanTrickHeld(false);
at(800, 300);
check('then let go: the real cursor', !LM.scanTrickActive && near(LM.cursorX, 700));

/* line split (the real lineSplitStillValid / stopLineSplit): the lock ends at once when its unit
 * dies or the multibox unit is switched, and the real cursor is sent */
{
  const ls = vm.runInContext('({\n' + cut('        lineSplitStillValid() {', '        /* Hotkey action (hk-lineSplit). */') + cut('        stopLineSplit() {', '        /* Line split status') + '\n})', ctx) as Record<string, unknown>;
  Object.assign(LM, ls);
  let sent = 0;
  LM.lineSplitSeq = 0; LM._unit = 0; LM._cells = { 0: {}, 1: {} };
  LM.getLineSplitUnitNumber = () => LM._unit!; LM.getLineSplitCell = n => LM._cells![n] || null;
  LM.sendPosition = () => { sent++; }; LM.updateLineSplitStatus = () => { };
  const lock = () => { LM.lineSplitActive = true; LM.lineSplitTarget = { x: 5, y: 6 }; LM.lineSplitUnit = 0; LM._unit = 0; LM._cells = { 0: {}, 1: {} }; sent = 0; };
  lock(); at(800, 300);
  check('line split: the locked spot while its unit lives', LM.cursorX === 5 && LM.cursorY === 6);
  LM._unit = 1; at(800, 300);
  check('line split: switched to the other multibox unit, the lock ends and the real cursor is sent', !LM.lineSplitActive && LM.lineSplitTarget === null && near(LM.cursorX, 700) && sent === 1);
  lock(); delete LM._cells![0]; at(800, 300);
  check('line split: its unit died, the lock ends and the real cursor is sent', !LM.lineSplitActive && near(LM.cursorX, 700) && sent === 1);
  lock(); LM.stopLineSplit!(); LM.stopLineSplit!();
  check('line split: stopped twice (blur after the end) sends once', sent === 1);
  LM.lineSplitActive = false;
}

/* phones (window.LM_IS_MOBILE): the browser's emulated (trusted) mousemove after a tap leaves the
 * cursor alone; the joystick's own untrusted mouseAt events still move it. Both listeners: the
 * window capture one (world-cell-updates.js) and canvas.onmousemove (render-webgl-init.js) */
{
  const msrc = main.replace(/\r/g, '');
  const cutN = (a: string, b: string): string => { const i = msrc.indexOf(a), j = msrc.indexOf(b, i); if (i < 0 || j < 0) throw new Error('not found in ogario.v4.js: ' + a); return msrc.slice(i, j); };
  const winSrc = cutN("window.addEventListener('mousemove',", "window.addEventListener('mousedown',");
  /* to the close of the setCanvas method that sets it (grid recovery helpers follow it) */
  const canSrc = cutN('this.canvas.onmousemove =', '\n        },');
  type MoveFn = (ev: { clientX: number; clientY: number; isTrusted: boolean; sourceCapabilities?: { firesTouchEvents: boolean } }) => void;
  const mctx: {
    window: { addEventListener?: (t: string, fn: MoveFn) => void; lmIsEmulatedMouse?: ((ev: { isTrusted: boolean; sourceCapabilities?: { firesTouchEvents: boolean } }) => boolean) | undefined; LM_IS_MOBILE?: boolean };
    app: ScanLM; LM: ScanLM;
    self_: { canvas: { onmousemove?: MoveFn } };
    winMove?: MoveFn;
  } = { window: {}, app: LM, LM, self_: { canvas: {} } };
  mctx.window.addEventListener = (_t, fn) => { mctx.winMove = fn; };
  vm.createContext(mctx);
  vm.runInContext(winSrc, mctx);
  vm.runInContext('(function () { ' + canSrc + ' }).call(self_)', mctx);
  /* the one emulated-mouse test, LMmobile.js lmIsEmulatedMouse (a fake clock for the 700 ms window) */
  const mob = fs.readFileSync(path.join(root, 'LMmobile', 'LMmobile.js'), 'utf8').replace(/\r/g, '');
  const hi = mob.indexOf('    var _lmLastTouchAt = 0;'), hj = mob.indexOf('\n    };\n', mob.indexOf('window.lmIsEmulatedMouse = function'));
  check('LMmobile.js: lmIsEmulatedMouse found', hi > 0 && hj > hi);
  let now = 1e6;
  const touch: Record<string, (() => void) | false> = {};
  const hctx: {
    Date: { now: () => number };
    window: {
      addEventListener: (t: string, f: () => void, o?: { capture?: boolean }) => void;
      lmIsEmulatedMouse?: (ev: { isTrusted: boolean; sourceCapabilities?: { firesTouchEvents: boolean } }) => boolean;
    };
  } = { Date: { now: () => now }, window: { addEventListener: (t, f, o) => { touch[t] = (o && o.capture) ? f : false; } } };
  vm.createContext(hctx);
  vm.runInContext(mob.slice(hi, hj + 7), hctx);
  const emu = hctx.window.lmIsEmulatedMouse!;
  check('LMmobile.js: touchstart, touchmove, touchend and touchcancel are tracked (capture)', ['touchstart', 'touchmove', 'touchend', 'touchcancel'].every((t) => typeof touch[t] === 'function'));
  now += 5000; (touch.touchstart as () => void)(); now += 600; (touch.touchmove as () => void)(); now += 600;
  check('LMmobile.js: a finger still moving (touchmove) keeps the 700 ms window open', emu({ isTrusted: true }) === true);
  now += 800;
  check('LMmobile.js: 800 ms after the last touchmove a trusted mouse is real', emu({ isTrusted: true }) === false);
  mctx.window.lmIsEmulatedMouse = emu;
  const fromTouch = { firesTouchEvents: true }, fromMouse = { firesTouchEvents: false };
  const handlers: Array<[string, MoveFn | undefined]> = [['window capture listener', mctx.winMove], ['canvas.onmousemove', mctx.self_.canvas.onmousemove]];
  for (const [name, fn] of handlers) {
    check(name + ': found', typeof fn === 'function');
    if (typeof fn !== 'function') continue;
    mctx.window.LM_IS_MOBILE = true;
    at(800, 300);
    fn({ clientX: 10, clientY: 20, isTrusted: true, sourceCapabilities: fromTouch });
    check(name + ': phone, a trusted mousemove from touch (emulated after a tap) leaves the cursor', LM.clientX === 800 && LM.clientY === 300);
    now += 5000; (touch.touchend as () => void)();
    fn({ clientX: 10, clientY: 20, isTrusted: true });
    check(name + ': phone, no sourceCapabilities: a trusted mousemove within 700 ms of a touch leaves the cursor', LM.clientX === 800 && LM.clientY === 300);
    fn({ clientX: 11, clientY: 21, isTrusted: true, sourceCapabilities: fromMouse });
    check(name + ': phone, a real mouse (sourceCapabilities, not from touch) moves it even right after a touch', LM.clientX === 11 && LM.clientY === 21);
    now += 800;
    fn({ clientX: 12, clientY: 22, isTrusted: true });
    check(name + ': phone, no sourceCapabilities: a trusted mousemove 800 ms after the last touch moves it (a mouse connected later)', LM.clientX === 12 && LM.clientY === 22);
    fn({ clientX: 10, clientY: 20, isTrusted: false, sourceCapabilities: fromTouch });
    check(name + ': phone, an untrusted (joystick mouseAt) mousemove moves it', LM.clientX === 10 && LM.clientY === 20);
    /* LMmobile.js from another version (cached) without the helper: no throw, a trusted mousemove is
     * skipped and the joystick's untrusted one moves it */
    delete mctx.window.lmIsEmulatedMouse;
    let threw = false;
    at(800, 300);
    try { fn({ clientX: 13, clientY: 23, isTrusted: true }); } catch { threw = true; }
    check(name + ': phone, helper missing: a trusted mousemove does not throw and leaves the cursor', !threw && LM.clientX === 800 && LM.clientY === 300);
    try { fn({ clientX: 14, clientY: 24, isTrusted: false }); } catch { threw = true; }
    check(name + ': phone, helper missing: an untrusted (joystick) mousemove moves it', !threw && LM.clientX === 14 && LM.clientY === 24);
    mctx.window.lmIsEmulatedMouse = emu;
    mctx.window.LM_IS_MOBILE = false;
    fn({ clientX: 30, clientY: 40, isTrusted: true, sourceCapabilities: fromTouch });
    check(name + ': desktop, a real mousemove moves it', LM.clientX === 30 && LM.clientY === 40);
  }
  /* window.onmousedown / onmouseup (input-handlers.js): only the MOUSE LEFT trigger of an emulated
   * tap is skipped; a real mouse on a tablet runs it, and the mouseup release is never filtered */
  const md = cutN('    window.onmousedown = function (event) {', '    window.onmouseup = function (event) {');
  const mu = cutN('    window.onmouseup = function (event) {', "    window.addEventListener('mouseup', function (event) {");
  const down: string[] = [], up: string[] = [];
  interface MouseEvt { which: number; isTrusted: boolean; target: { tagName?: string }; sourceCapabilities?: { firesTouchEvents: boolean }; preventDefault(): void }
  const ictx: {
    window: {
      LM_IS_MOBILE: boolean;
      lmIsEmulatedMouse?: typeof emu;
      legendmod: null;
      document?: { activeElement: { tagName: string; blur(): void } };
      onmousedown?: (ev: MouseEvt) => void;
      onmouseup?: (ev: MouseEvt) => void;
    };
    LM: { _lmSpecClickAt(): void };
    _lmMouseHeld: Record<number, boolean>;
    _lmMouseCmdHeld: Record<number, string>;
    _lmIsHkField: () => boolean;
    _lmMouseCmd: (w: number) => string;
    $: () => { is(): boolean };
    defaultmapsettings: Record<string, unknown>;
    drawRender: Record<string, unknown>;
    application: Record<string, unknown>;
    _lmMouseCmdDown: (w: number, c: string) => void;
    hotkeysCommand: Record<string, { keyUp(): void }>;
  } = {
    window: { LM_IS_MOBILE: true, lmIsEmulatedMouse: emu, legendmod: null }, LM: { _lmSpecClickAt() {} },
    _lmMouseHeld: {}, _lmMouseCmdHeld: {}, _lmIsHkField: () => false, _lmMouseCmd: (w) => w === 1 ? 'split' : '',
    $: () => ({ is: () => false }), defaultmapsettings: {}, drawRender: {}, application: {},
    _lmMouseCmdDown: (w, c) => { down.push(c); ictx._lmMouseCmdHeld[w] = c; },
    hotkeysCommand: { split: { keyUp: () => { up.push('split'); } } }
  };
  vm.createContext(ictx);
  vm.runInContext(md + mu, ictx);
  const mev = (o: Partial<MouseEvt> & { isTrusted: boolean }): MouseEvt => Object.assign({ which: 1, target: {}, preventDefault() {} }, o);
  now += 5000;
  ictx.window.onmousedown!(mev({ isTrusted: true, sourceCapabilities: fromTouch }));
  check('window.onmousedown: phone, a tap\'s emulated click does not run the MOUSE LEFT hotkey', down.length === 0);
  ictx.window.onmousedown!(mev({ isTrusted: true, sourceCapabilities: fromMouse }));
  check('window.onmousedown: real mouse on a tablet: the left-click hotkey works', down.join() === 'split');
  (touch.touchstart as () => void)();
  ictx.window.onmouseup!(mev({ isTrusted: true }));
  check('window.onmouseup: the release is never filtered (a real button held across a touch is released)', up.join() === 'split');
  now += 800;
  ictx.window.onmousedown!(mev({ isTrusted: true }));
  check('window.onmousedown: no sourceCapabilities, 800 ms after the last touch: the left-click hotkey works', down.length === 2);
  delete ictx.window.lmIsEmulatedMouse;
  let mdThrew = false;
  try { ictx.window.onmousedown!(mev({ isTrusted: true })); } catch { mdThrew = true; }
  check('window.onmousedown: phone, helper missing (another LMmobile.js version): no throw, the trusted click is skipped', !mdThrew && down.length === 2);
  ictx.window.lmIsEmulatedMouse = emu;
  ictx.window.LM_IS_MOBILE = false;
  ictx.window.onmousedown!(mev({ isTrusted: true, sourceCapabilities: fromTouch }));
  check('window.onmousedown: desktop runs the left-click hotkey', down.length === 3);
  /* IN-6: a button that runs a command on the game takes the focus from a text field (the chat
   * input kept it: Space / W typed into it); a button without a command or a click in a field
   * leaves the focus alone */
  let blurred = 0;
  ictx.window.document = { activeElement: { tagName: 'INPUT', blur() { blurred++; } } };
  ictx.window.onmousedown!(mev({ isTrusted: true }));
  check('window.onmousedown: the chat input focused, a left click running its hotkey takes the focus from it', blurred === 1 && down.length === 4);
  const b1 = blurred;
  ictx.window.onmousedown!(mev({ which: 3, isTrusted: true }));
  ictx.window.onmousedown!(mev({ isTrusted: true, target: { tagName: 'INPUT' } }));
  check('window.onmousedown: no command on the button, or a click in a field: the focus stays', blurred === b1);
  ictx.window.document.activeElement = { tagName: 'BODY', blur() { blurred++; } };
  ictx.window.onmousedown!(mev({ isTrusted: true }));
  check('window.onmousedown: nothing typed into (body focused): nothing blurred', blurred === b1 && down.length === 5);
  delete ictx.window.document;
  at(800, 300);
}

/* no settings: the movement code reads none, the defaults, schema and Settings tab have none */
const engine = cut('        SCAN_TRICK_DIRECTIONS:', '        getScanTrickDirection() {') + cut('        getCursorPosition() {', '        getLineSplitSettings() {');
check('the Scan Trick code reads no setting', !/defaultmapsettings\s*\.\s*scanTrick|defaultmapsettings\s*\[\s*['"]scanTrick/.test(engine));
check('no Scan Trick setting, section, control, help or notice in the core',
  !/\bscanTrick(Rounded|OnlyWhileLMB|Directions|Distance|RoundedDistance|Status|Group)\b|addScanTrickControls|scan-trick-(help|status|direction)|game1\.scan\.|'scanTrick'/.test(main.replace(/\/\*[\s\S]*?\*\//g, '')));

console.log(fail ? fail + ' scan trick check(s) FAILED' : 'all scan trick checks passed');
process.exit(fail ? 1 : 0);
