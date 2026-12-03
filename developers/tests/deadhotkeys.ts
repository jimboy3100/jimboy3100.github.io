/* Hotkeys removed because nothing worked behind them: "Switch server [public/private]" (its
 * private relay never had an address) and "Show/hide quest" (its HUD box was never filled). A key
 * saved on them is dropped quietly (lmRenameOldHotkeys, for the stored hotkeys and the settings
 * profiles), so the default '-' of the server switch is free again. The functions are taken
 * from ogario/ogario.v4.js and run in a vm. The texts of these and of two commands that no longer
 * exist (Multibox toggle back, Show developer console) are not shipped.
 * node developers/tests/deadhotkeys.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import vm = require('vm');
import path = require('path');
import mbaction = require('./lib/mbaction');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const root = path.join(__dirname, '..', '..');
const read = (p: string): string => _lmReadSource(p);
let fail = 0;
const check = (n: string, c: boolean, extra?: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || extra === undefined ? '' : '  ' + JSON.stringify(extra))); if (!c) fail++; };

const hkSrc = _lmReadSource('ogario/hotkeysCommand.js').replace(/\r\n/g, '\n');
const v4 = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
const gone = ['hk-switchServerMode', 'hk-showQuest', 'hk-multiboxback'];
gone.forEach(c => check(c + ': no hotkey command', hkSrc.indexOf("'" + c + "'") < 0));
/* texts of commands that do not exist are not shipped */
{
  const en = read('languages/lm-en.js');
  ['settings.hk-switchServerMode', 'settings.hk-showQuest', 'settings.hk-multiboxback', 'settings.hk-showDevConsole', 'game1.ps.toPrivate']
    .forEach(k => check(k + ': no text', en.indexOf('"' + k + '"') < 0));
}

/* a key saved on a removed hotkey is free again, the other keys stay */
{
  const a = v4.indexOf('function lmRenameOldHotkeys(map) {'), b = v4.indexOf('\n}', a);
  const hk: Record<string, string> = { '-': 'hk-switchServerMode', 'ALT+Q': 'hk-showQuest', 'ALT+R': 'hk-dance', W: 'hk-feed' };
  const ctx: { hotkeys: Record<string, string>; changed?: boolean } = { hotkeys: hk };
  let err: unknown = null;
  try { vm.runInNewContext(v4.slice(a, b + 2) + '\nchanged = lmRenameOldHotkeys(hotkeys);', ctx); } catch (e) { err = e; }
  check('stored keys on the removed hotkeys dropped', !err && ctx.changed === true && !('-' in hk) && !('ALT+Q' in hk) && hk.W === 'hk-feed');
  /* Dance is back: a saved Alt+R on it stays */
  check('stored Alt+R on Dance kept', hk['ALT+R'] === 'hk-dance');
}

/* Hotkeys removed 2026-11-30 (owner), except Full Map (hk-showSpectator, V) restored per #93:
 * In-game spectator, private minimap, the four targeting keys, quit game, hide teammates' names,
 * transparent skins stay removed. Their buttons and switches stay. A key, mouse button or pad button
 * saved on them ('+' was default on quitGame) is free again, also on the hotkeys deleted before without
 * that rule (director, pings, enlarge minimap, screenshots, precision zoom, practice, commands 31-50);
 * radial menu / editor, the in-game spectator camera, Full Map and commands 1-30 keep theirs. */
{
  const removed = ['hk-showIngameSpectator', 'hk-privateMiniMap', 'hk-cancelTargeting', 'hk-changeTarget',
    'hk-showTargeting', 'hk-setTargeting', 'hk-quitGame', 'hk-hideTeammatesNames', 'hk-transparentSkins'];
  const earlier = ['hk-director', 'hk-dirAuto', 'hk-dirBroadcast', 'hk-dirWatchNext', 'hk-dirWatchPrev', 'hk-dirWatchAdd', 'hk-dirMarkSave',
    'hk-dirMark1', 'hk-dirMark2', 'hk-dirMark3', 'hk-dirMark4', 'hk-dirMark5', 'hk-pingHelp', 'hk-pingDanger', 'hk-pingGoHere', 'hk-pingVirus',
    'hk-bigMinimap', 'hk-precisionZoom', 'hk-screenshotCapture', 'hk-screenshotTool', 'hk-practice'];
  for (let i = 31; i <= 50; i++) earlier.push('hk-comm' + i);
  const kept = ['hk-showSpectator', 'hk-radialMenu', 'hk-radialEditor', 'hk-ingameSpectatorMode', 'hk-feed', 'hk-showHUD'];
  for (let i = 1; i <= 30; i++) kept.push('hk-comm' + i);
  let fullSpecCalls = 0;
  const ctx: {
    console: Console;
    Object: ObjectConstructor;
    String: StringConstructor;
    Array: ArrayConstructor;
    JSON: JSON;
    Math: Math;
    lmT: (k: string) => string;
    textLanguage: Record<string, unknown>;
    chatCommand: Record<string, unknown>;
    toastr: { info(): void };
    window?: unknown;
    $?: () => { toggle(): void; trigger(): void; val(): string };
    defaultmapsettings?: Record<string, unknown>;
    application?: { setShowFullSpectator(): void };
    hotkeysCommand?: Record<string, { defaultKey?: string; keyDown(): void }>;
  } = { console, Object, String, Array, JSON, Math, lmT: k => k, textLanguage: {}, chatCommand: {}, toastr: { info() { } } };
  ctx.window = ctx; ctx.$ = () => ({ toggle() { }, trigger() { }, val() { return ''; } }); ctx.defaultmapsettings = {};
  ctx.application = { setShowFullSpectator() { fullSpecCalls++; } };
  vm.createContext(ctx);
  vm.runInContext(hkSrc, ctx);
  const hc = ctx.hotkeysCommand!;
  removed.concat(earlier).forEach(id => check(id + ': no hotkey command', !hc[id]));
  check('kept: Full Map, radial menu / editor, in-game spectator camera, commands 1-30', kept.every(id => !!hc[id]));
  check('only hk-showSpectator has default V, and no command has + as default',
    hc['hk-showSpectator'].defaultKey === 'V' &&
    !Object.keys(hc).some(id => (id !== 'hk-showSpectator' && hc[id].defaultKey === 'V') || hc[id].defaultKey === '+'));
  hc['hk-showSpectator'].keyDown();
  check('hk-showSpectator keyDown invokes application.setShowFullSpectator once', fullSpecCalls === 1);
  const a = v4.indexOf('function lmRenameOldHotkeys(map) {'), b = v4.indexOf('\n}', a);
  const run = (hk: Record<string, string>) => vm.runInNewContext(v4.slice(a, b + 2) + '\nlmRenameOldHotkeys(hk);', { hk }) as boolean;
  const all = removed.concat(earlier);
  const keyName: Record<string, (i: number) => string> = { kb: i => 'ALT+' + i, mouse: i => 'MOUSE ' + i, pad: i => 'PAD ' + i };
  Object.keys(keyName).forEach(how => {
    const hk: Record<string, string> = {}, want: Record<string, string> = {};
    all.forEach((id, i) => { hk[keyName[how](i)] = id; });
    if (how === 'kb') { hk.V = 'hk-showSpectator'; want.V = 'hk-showSpectator'; hk['+'] = 'hk-quitGame'; }
    kept.forEach((id, i) => { hk[keyName[how](100 + i)] = id; want[keyName[how](100 + i)] = id; });
    const changed = run(hk);
    check(how + ': saved keys on every removed hotkey are free, the kept ones (including Full Map V) stay', changed === true && JSON.stringify(hk) === JSON.stringify(want));
  });
  const en = read('languages/lm-en.js'), el = read('languages/lm-el.js');
  removed.forEach(id => check('settings.' + id + ': no text', en.indexOf('"settings.' + id + '"') < 0 && el.indexOf('"settings.' + id + '"') < 0));
  check('kept labels (including Full Map) still shipped in en and el',
    ['settings.hk-showSpectator', 'settings.hk-radialMenu', 'settings.hk-ingameSpectatorMode'].every(k => en.indexOf('"' + k + '"') >= 0 && el.indexOf('"' + k + '"') >= 0));
  /* the quit game feature and the methods only these hotkeys called are gone; the spectator
   * toggles (top bar), the targeting actions (the targeting panel buttons) and setTargetingHUD stay */
  check('no quit game method (app) nor packet sender (opcode 57)', !/\n\s+quitGame\(\) \{/.test(v4) && !/\n\s+sendQuitGame\(\) \{/.test(v4));
  check('no setShowTargeting / setTransparentSkins / setHideTeammatesNames', !/\n\s+(setShowTargeting|setTransparentSkins|setHideTeammatesNames)\(\) \{/.test(v4));
  check('kept: setShowFullSpectator, setShowIngameSpectator, setTargetingHUD',
    ['setShowFullSpectator', 'setShowIngameSpectator', 'setTargetingHUD'].every(m => new RegExp('\\n\\s+' + m + '\\(\\) \\{').test(v4)));
}

/* the public relay is the only one: connect() opens it, whatever an old page state says */
{
  const a = v4.indexOf('        connect() {\n'), b = v4.indexOf('\n        Socket3connect(srv) {', a);
  const opened: string[] = [];
  class WS {
    static CONNECTING = 0;
    static OPEN = 1;
    url: string;
    readyState = 0;
    onopen?: () => void;
    constructor(url: string) { this.url = url; opened.push(url); }
  }
  const app = vm.runInNewContext('({ publicIP: "wss://relay", privateIP: "wss://other", privateMode: true, socket: null, flushData() {}, flushPartyData() {}, setParty() {}, closeConnection() {},' +
    v4.slice(a, b) + '})', { WebSocket: WS, clearTimeout() {}, console }) as { connect(): void; socket?: WS };
  let err: unknown = null;
  try { app.connect(); } catch (e) { err = e; }
  check('connect opens the public relay', !err && opened.length === 1 && opened[0] === 'wss://relay' && typeof app.socket?.onopen === 'function');
  check('no server switch method left', !/\n        switchServerMode\(\) \{/.test(v4));
}

/* the quest box (never filled) is gone from the page and the styles, the Battle Royale HUD next to it stays */
{
  check('no quest HUD element', v4.indexOf('quest-hud') < 0 && v4.indexOf('<div id="btl-hud" class="hud"></div>') > 0);
  check('no quest HUD styles', ['css/legend.css', 'css/ogario.v3.css'].every(f => read(f).indexOf('quest-hud') < 0));
  check('no quest show/hide methods', !/\n        set(Show)?Quest\(\) \{/.test(v4));
  /* nor the Settings > Extras row that moved agar.io's #showQuest box in under its label (skipStats stays) */
  check('no Show quest row in Extras', v4.indexOf('#showQuest') < 0 && v4.indexOf('$("#skipStats").appendTo($(".skipStats"));') > 0);
  check('settings.showQuest: no text', read('languages/lm-en.js').indexOf('"settings.showQuest"') < 0);
}

/* The hotkeys while the main player (P1) is dead or spectating (decision 8): the real key and mouse
 * button handlers (document.onkeydown / onkeyup, window.onmousedown / onmouseup) and the real hotkey
 * commands of ogario/hotkeysCommand.js, on the actions of developers/tests/lib/mbaction.js. A living
 * multibox unit you selected gets from each key or button exactly what P1 gets while it plays; a
 * selected unit that is dead or on a closed socket gets nothing (nor does P1). With P1 spectating, a
 * left click on the game is the unit's (its bound command), not a spectate follow pick. */
{
  const { world } = mbaction;
  const W = world({ v4 });
  const kA = v4.indexOf('    var _lmHeldByCode = {};'), kB = v4.indexOf('    /* A window that keeps keyup events', kA);
  const mA = v4.indexOf('    var _lmMouseHeld = {};'), mB = v4.indexOf('    window.onbeforeunload', mA);
  if (W.missing || kA < 0 || kB < 0 || mA < 0 || mB < 0) check('key / mouse handler code found', false);
  else {
    const c = W.ctx as unknown as Record<string, unknown> & {
      keyBlind?: Record<string, boolean>;
      hotkeys?: Record<string, string>;
      _menu?: boolean;
      document: {
        addEventListener?: () => void;
        onkeydown?: (e: unknown) => void;
        onkeyup?: (e: unknown) => void;
      };
      onmousedown?: (e: unknown) => void;
      onmouseup?: (e: unknown) => void;
    };
    vm.runInContext(hkSrc, c);
    Object.assign(c, {
      hotkeysSetup: { inputClassName: 'custom-key-in', getPressedKey: (e: { key: string }) => e.key, mouseKey: (w: number) => ({ 1: 'MOUSE LEFT', 3: 'MOUSE RIGHT' } as Record<number, string>)[w] || '' },
      drawRender: {}, document: { addEventListener() { } }, addEventListener() { }
    });
    vm.runInContext(v4.slice(kA, kB) + '\n' + v4.slice(mA, mB), c);
    const keys: Record<string, string> = { split: 'hk-split', doubleSplit: 'hk-doubleSplit', tripleSplit: 'hk-tripleSplit', split16: 'hk-split16', popSplit: 'hk-popSplit',
      crazyDoubleSplit: 'hk-crazyDoubleSplit', feed: 'hk-feed', macroFeed: 'hk-macroFeed', macroFeedPerm: 'hk-macroFeedPerm', lineSplit: 'hk-lineSplit' };
    const canvas = { tagName: 'CANVAS', className: '', closest: () => null };
    const key = (k: string, up?: boolean) => c.document[up ? 'onkeyup' : 'onkeydown']!({ key: k, keyCode: 75, target: canvas, preventDefault() { } });
    const btn = (w: number, up?: boolean) => c[up ? 'onmouseup' : 'onmousedown']!({ which: w, button: w - 1, target: canvas, preventDefault() { } });
    /* one press of the input bound to cmd: held commands 100 ms, the toggle pressed again after 100 ms */
    const press = (how: string, cmd: string) => {
      c.keyBlind = {}; c.hotkeys = how === 'key' ? { K: cmd } : { 'MOUSE RIGHT': cmd };
      const down = () => (how === 'key' ? key('K') : btn(3)), up = () => (how === 'key' ? key('K', true) : btn(3, true));
      down(); if (cmd === 'hk-macroFeed') W.advance(100); up();
      if (cmd === 'hk-macroFeedPerm') { W.advance(100); down(); up(); }
      W.advance(2000);
    };
    for (const how of ['key', 'mouse']) {
      for (const a of Object.keys(keys)) {
        W.state({ main: 'alive', focus: 0 }); press(how, keys[a]); const ref = W.kinds('main');
        const got = (['dead', 'spectating'] as const).map((m) => { W.state({ main: m, focus: 2 }); press(how, keys[a]); return W.kinds('u2') === ref && W.count('main') === 0; });
        const none = (['dead', 'stale'] as const).map((u) => { W.state({ main: 'dead', unit: u, focus: 2 }); press(how, keys[a]); return W.log.length === 0; });
        check((how === 'key' ? 'key' : 'mouse button') + ' ' + keys[a] + ', P1 dead / spectating, living P2 selected: P2 gets what P1 gets; P2 dead / closed socket: nothing',
          ref.length > 0 && got.every(Boolean) && none.every(Boolean));
      }
    }
    /* the left button while P1 spectates */
    let picks = 0;
    W.state({ main: 'spectating', focus: 2 }); W.lm()._lmSpecCellPick = () => { picks++; };
    c.keyBlind = {}; c.hotkeys = { 'MOUSE LEFT': 'hk-split' }; btn(1); btn(1, true); W.advance(500);
    check('P1 spectating, living P2 selected: a left click splits P2 once and is no spectate follow pick', W.kinds('u2') === 'split' && W.count('main') === 0 && picks === 0);
    picks = 0; W.state({ main: 'spectating', focus: 0 }); W.lm()._lmSpecCellPick = () => { picks++; };
    c.keyBlind = {}; c.hotkeys = { 'MOUSE LEFT': 'hk-split' }; btn(1); btn(1, true); W.advance(500);
    check('P1 spectating, no unit selected: the left click still picks the player to follow (nothing sent)', picks === 1 && W.log.length === 0);
    W.state({ main: 'dead', focus: 2 }); c._menu = true;
    c.keyBlind = {}; c.hotkeys = { 'MOUSE RIGHT': 'hk-split' }; btn(3); btn(3, true); W.advance(500);
    check('the menu open: a mouse button does nothing (also for a living P2)', W.log.length === 0);
  }
}

/* The real document.onkeydown / onkeyup of input-handlers.js on stub commands (the key name is
 * the event's k, as getPressedKey would give it). */
{
  const kA = v4.indexOf('    var _lmHeldByCode = {};'), kB = v4.indexOf('    /* A window that keeps keyup events', kA);
  if (kA < 0 || kB < 0) check('key handler code found', false);
  else {
    const log: string[] = [];
    const cmd = (n: string, hold?: boolean) => ({ keyDown() { log.push(n + ' down'); }, keyUp: hold ? () => log.push(n + ' up') : null });
    interface TestEv {
      k: string;
      keyCode: number;
      key: string;
      target: Record<string, unknown>;
      preventDefault(): void;
      dp?: boolean;
      metaKey?: boolean;
      isComposing?: boolean;
    }
    const c: {
      console: Console;
      Object: ObjectConstructor;
      keyBlind: Record<string, boolean>;
      hotkeys: Record<string, string>;
      log: string[];
      boxHidden: number;
      hotkeysCommand: Record<string, { keyDown(): void; keyUp: (() => void) | null }>;
      hotkeysSetup: { inputClassName: string; getPressedKey(e: TestEv): string; setHotkey(k: string, id: string): void };
      application: { showMenu(): void };
      document: { onkeydown?: (e: TestEv) => void; onkeyup?: (e: TestEv) => void };
      window?: unknown;
      $?: (sel: string) => { hide(): void };
    } = { console, Object, keyBlind: {}, hotkeys: {}, log, boxHidden: 0,
      hotkeysCommand: { 'hk-macroFeed': cmd('feed', true), 'hk-split': cmd('split'), 'hk-chatMessage': cmd('chat'), 'hk-clearChat': cmd('clear', true), 'hk-doubleSplit': cmd('double') },
      hotkeysSetup: { inputClassName: 'custom-key-in', getPressedKey: (e) => e.k, setHotkey(k, id) { c.hotkeys[k] = id; log.push('bind ' + k); } },
      application: { showMenu() { } }, document: {} };
    c.window = c;
    c.$ = (sel) => ({ hide() { if (sel === '#message-box') c.boxHidden++; } });
    vm.createContext(c);
    vm.runInContext(v4.slice(kA, kB), c);
    const canvas = { tagName: 'CANVAS', className: '' };
    const ev = (k: string, code: number, o?: Record<string, unknown>): TestEv => Object.assign({ k, keyCode: code, key: k, target: canvas, preventDefault(this: TestEv) { this.dp = true; } }, o || {});
    const down = (e: TestEv): TestEv => { c.document.onkeydown!(e); return e; }, up = (e: TestEv): TestEv => { c.document.onkeyup!(e); return e; };
    const reset = (hk: Record<string, string>) => { c.keyBlind = {}; c.hotkeys = hk; log.length = 0; };

    /* IN-1: macOS sends no keyup for a key let go while Cmd is down: letting Cmd go releases the
     * keys the game took (macro feed stops), a held bare modifier stays held */
    reset({ E: 'hk-macroFeed' });
    down(ev('CTRL', 17)); down(ev('E', 69)); down(ev('META', 91, { metaKey: true }));
    up(ev('META', 91, { key: 'Meta' }));
    check('Cmd let go: the held macro feed key is released (its keyUp runs once), a held Ctrl stays held',
      log.join() === 'feed down,feed up' && !c.keyBlind.E && c.keyBlind.CTRL === true, log);
    up(ev('E', 69)); down(ev('E', 69)); up(ev('E', 69));
    check('    ... the late keyup of E runs nothing, the next press of E feeds again', log.join() === 'feed down,feed up,feed down,feed up', log);

    /* IN-2: in the chat input Enter always sends (runs the chat command, not what Enter is bound
     * to); the chat key sends only when it types no character; Esc still cancels */
    const msg = { tagName: 'INPUT', id: 'message', className: '', value: 'hello', blur() { log.push('blur'); } };
    const inMsg = (k: string, code: number, key: string, o?: Record<string, unknown>) => ev(k, code, Object.assign({ key, target: msg }, o || {}));
    reset({ T: 'hk-chatMessage', 'spec-messageKey': 'T', ENTER: 'hk-split' });
    let e = down(inMsg('T', 84, 't')); up(inMsg('T', 84, 't'));
    check('chat on T: typing "t" in the chat types it (nothing sent)', !e.dp && log.length === 0, log);
    e = down(inMsg('ENTER', 13, 'Enter')); up(inMsg('ENTER', 13, 'Enter'));
    check('chat on T, Enter bound to split: Enter in the chat sends the message (no split)', !!e.dp && log.join() === 'chat down', log);
    reset({ 'spec-messageKey': '' });
    down(inMsg('ENTER', 13, 'Enter')); up(inMsg('ENTER', 13, 'Enter'));
    check('chat key unbound (box opened from a nick): Enter sends', log.join() === 'chat down', log);
    reset({ F2: 'hk-chatMessage', 'spec-messageKey': 'F2' });
    e = down(inMsg('F2', 113, 'F2')); up(inMsg('F2', 113, 'F2'));
    check('chat on F2 (types nothing): F2 in the chat sends', !!e.dp && log.join() === 'chat down', log);
    reset({ ENTER: 'hk-chatMessage', 'spec-messageKey': 'ENTER' });
    down(inMsg('ENTER', 13, 'Enter', { isComposing: true }));
    check('Enter that ends an IME composition sends nothing', log.length === 0, log);
    reset({ ENTER: 'hk-chatMessage', 'spec-messageKey': 'ENTER', W: 'hk-split' });
    e = down(inMsg('W', 87, 'w'));
    check('default chat on Enter: letters in the chat type, run nothing', !e.dp && log.length === 0, log);
    const hid = c.boxHidden;
    e = down(inMsg('ESC', 27, 'Escape'));
    check('Esc in the chat still cancels: text cleared, box closed, nothing sent', !!e.dp && msg.value === '' && c.boxHidden === hid + 1 && log.join() === 'blur', log);

    /* IN-4: a key pressed on a hotkey field binds it and runs nothing, also not the keyUp of the
     * command it was just bound to (C on Clear chat emptied the chat on release); the same for a
     * bare Shift bound on its release */
    const fld = { tagName: 'INPUT', id: 'hk-clearChat', className: 'custom-key-in' };
    reset({});
    down(ev('C', 67, { target: fld })); up(ev('C', 67, { target: fld }));
    check('C pressed on the Clear chat field: bound, its keyUp does not run', c.hotkeys.C === 'hk-clearChat' && log.join() === 'bind C' && !c.keyBlind.C, log);
    reset({});
    down(ev('SHIFT', 16, { target: fld })); up(ev('SHIFT', 16, { target: fld }));
    check('Shift pressed alone on the field: bound on release, its keyUp does not run', c.hotkeys.SHIFT === 'hk-clearChat' && log.join() === 'bind SHIFT', log);
    down(ev('SHIFT', 16)); up(ev('SHIFT', 16));
    check('    ... on the game the bound key then works (keyDown and keyUp)', log.join() === 'bind SHIFT,clear down,clear up', log);

    /* the free spectate row's key (hotkeys['spec-freeSpectate'], a key name, no command) runs no
     * command here: Q shared with Double split double splits (free spectate is spectateBlind's,
     * only while spectating: mbswap.js); the row on F with nothing on F runs nothing */
    reset({ Q: 'hk-doubleSplit', 'spec-freeSpectate': 'Q' });
    down(ev('Q', 81)); up(ev('Q', 81));
    check('Q on Double split and the free spectate row: Q double splits (once)', log.join() === 'double down', log);
    reset({ Q: 'hk-doubleSplit', 'spec-freeSpectate': 'F' });
    e = down(ev('F', 70)); up(ev('F', 70));
    check('the free spectate row on F, no command on F: F runs no command', !e.dp && log.length === 0, log);
  }
}

if (fail) { console.log(fail + ' check(s) failed'); process.exit(1); }
console.log('all removed hotkey checks passed');
