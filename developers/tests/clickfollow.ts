/* Spectate follows: always on, no option, no "Following ..." label, and they work from every
 * spectate mode, with the real code of ogario/ogario.v4.js and ogario/hotkeysCommand.js in a vm:
 *   - no Click to follow option: the old clickSpectate / lbClickSpectate / minimapClickSpectate
 *     values are dropped quietly on load and import
 *   - a leaderboard mass click, a player cell click and the "follow next leaderboard player" hotkey
 *     follow that player from the follow camera (Spectate), from free spectate and from Expanding
 *     Land World Spectate: free spectate is switched on first (the camera moves to the cursor sent,
 *     checked on the real sendPosition packet); they did nothing outside free spectate, and nothing
 *     at all with the option off (the default)
 *   - no follow while playing, while a multibox unit plays on, or when not spectating
 *   - the Expanding Land minimap click moves the World Spectate camera with no option
 *   - phones (real tap handlers of LMmobile/LMmobile.js): a short single tap on a player cell while
 *     spectating follows it through the desktop click path; drags, pinches, a second finger, long
 *     presses, buttons, the fixed joystick, the menu, the chat box and playing never do
 *   - camera lock stays gone; the spectator director (its hotkeys, saved data and module) is back
 * node developers/tests/clickfollow.js   (LM_ROOT=<other checkout> runs it on another version) */
'use strict';
import sourcePaths = require('./lib/source-paths');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
import fs = require('fs');
import vm = require('vm');
import path = require('path');
import hostHelpersMod = require('./lib/host-helpers');
import sourceAst = require('./lib/source-ast');
/* the engine's address helpers (stats/history-badges.js, loaded before ws-client.js and app-menu.js) */
Object.assign(global, hostHelpersMod.hostHelpers());
const root = process.env.LM_ROOT || path.join(__dirname, '..', '..');
const main = _lmReadSource('ogario/ogario.v4.js');
/* the code of ogario.v4.js by symbol name (lib/source-ast.ts) */
const mainAst = sourceAst.symbols(main, 'ogario.v4.js');
const hkSrc = _lmReadSource(_lmResolvePath('ogario/' + 'hotkeysCommand.js'));
const cut = (a: string, b: string): string => { const i = main.indexOf(a), j = main.indexOf(b, i); if (i < 0 || j < 0) throw new Error('not found in ogario.v4.js: ' + a); return main.slice(i, j); };
/* a method of an object literal (8-space indent), the first one after `after` */
const method = (name: string, after?: string): string => {
  const from = after ? main.indexOf(after) : 0;
  const i = main.indexOf('\n        ' + name + '(', from);
  if (i < 0 || from < 0) return name + ': function () { throw new Error("' + name + ' missing"); }';
  /* braces counted outside comments and strings */
  let d = 0, k = main.indexOf('{', i);
  for (; k < main.length; k++) {
    const ch = main[k], nx = main[k + 1];
    if (ch === '/' && nx === '/') { k = main.indexOf('\n', k); continue; }
    if (ch === '/' && nx === '*') { k = main.indexOf('*/', k + 2) + 1; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { for (k++; k < main.length && main[k] !== ch; k++) if (main[k] === '\\') k++; continue; }
    if (ch === '{') d++; else if (ch === '}' && !--d) break;
  }
  return name + ': function ' + main.slice(main.indexOf('(', i), k + 1);
};
let fail = 0;
const check = (n: string, c: unknown, info?: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : '  [' + String(info) + ']')); if (!c) fail++; };

interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}
function makeStorage(): StorageLike {
  const m = new Map<string, string>();
  return { getItem: k => (m.has(k) ? m.get(k)! : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } };
}
let created = 0, toasts = 0;
interface FakePoint { x: number; y: number }
interface LbRow { nick: string; id: number }
interface GhostCell { x: number; y: number; rawX?: number; mass: number; name?: string; cid?: number }
interface CellStub { x: number; y: number; size: number; nick: string; color: string }
interface SpecCellFollow { nick: string; color?: string; x: number; y: number; at: number }
interface LMStub {
  sent: (number | FakePoint)[];
  socket: { readyState: number; OPEN: number; send(b: ArrayBufferLike): void };
  connectionOpened: boolean;
  clientKey: number;
  protocolKey: number;
  isSocketOpen(): boolean;
  _lmConnIs(): boolean;
  sendMessage(v: DataView): void;
  sendPosition(a?: unknown, b?: unknown, c?: unknown, force?: boolean): void;
  sendFreeSpectate(): void;
  targetingLead(i: number): void;
  translateX(x: number): number;
  _lmSpawnEndsSpectate(): void;
  _lmSpecLbGhost(): FakePoint | null;
  _lmSpecCellPick(x: number, y: number): SpecCellFollow | null;
  _lmSpecCellPos(): unknown;
  _lmSpecClickAt(target: unknown): boolean;
  play: boolean;
  isSpectateEnabled: boolean;
  isFreeSpectate: boolean;
  _isWorldSpectating: boolean;
  isLegendWorld: boolean;
  vector: number[][];
  vnr: number;
  mapMinX: number;
  mapMaxX: number;
  mapMinY: number;
  mapMaxY: number;
  viewX: number;
  viewY: number;
  viewXTrue: number;
  viewYTrue: number;
  cursorX: number;
  cursorY: number;
  ghostCells: GhostCell[];
  leaderboard: LbRow[];
  cells: CellStub[];
  indexedCells: Record<string, unknown>;
  _connectSeq: number;
  _lmGhostRows?: LbRow[];
  _lmGhostRowsSeq: number;
  _lmGhostRowsNext: LbRow[] | null;
  _lmGhostRowsBad: boolean;
  _lmSpecLb?: number | null;
  _lmSpecLbRow?: LbRow | null;
  _lmSpecLbPt?: FakePoint | null;
  _lmSpecLbSeq?: number;
  _lmSpecCell?: SpecCellFollow | null;
  _lmLastCursorAt?: number;
  _worldSpecPanX?: number;
  _worldSpecPanY?: number;
  _senpaSpecMode?: number;
  serverType?: string;
  sigOpcodeMap?: Record<number, number>;
  canvasWidth?: number;
  canvasHeight?: number;
  viewScale?: number;
  [key: string]: unknown;
}
interface ClickFollowCtx {
  console: Console;
  JSON: JSON;
  Math: Math;
  Date: DateConstructor;
  Object: ObjectConstructor;
  Array: ArrayConstructor;
  Number: NumberConstructor;
  String: StringConstructor;
  isFinite: typeof isFinite;
  DataView: DataViewConstructor;
  ArrayBuffer: ArrayBufferConstructor;
  Uint8Array: Uint8ArrayConstructor;
  setTimeout(f: () => void): number;
  clearTimeout(): void;
  window?: ClickFollowCtx;
  localStorage?: StorageLike;
  LMEvents?: { _has(): boolean; emit(): void };
  document?: {
    createElement?(): { style: Record<string, unknown> };
    getElementById?(id: string): unknown;
    body?: { appendChild(): void };
  };
  toastr?: { info(): void };
  lmT?: (k: string) => string;
  _lmTH?: (k: string) => string;
  application?: { shortMassFormat(m: number): string; calculateMapSector(): string };
  getActiveSpect?: () => unknown;
  LM_SETTINGS_DEFAULTS?: Record<string, unknown>;
  _f?: Record<string, unknown>;
  ogario?: Record<string, unknown>;
  defaultSettings: { miniMapWidth?: number; miniMapTop?: number };
  defaultmapsettings?: Record<string, unknown>;
  legendmod?: LMStub;
  LM?: LMStub;
  userBots?: Record<string, unknown>;
  targetingLeadX?: string | number;
  multiboxPlayerEnabled?: number;
  lmGhostOfRow: (lm: LMStub, row: LbRow, hint?: number) => number;
  lmGhostOfName: (lm: LMStub, nick: string) => number;
  _ovVisible?: boolean;
  $?: () => { is(): boolean };
  innerWidth?: number;
  innerHeight?: number;
}
const ctx: ClickFollowCtx = {
  console, JSON, Math, Date, Object, Array, Number, String, isFinite, DataView, ArrayBuffer, Uint8Array,
  setTimeout(f: () => void) { f(); return 1; }, clearTimeout() { },
  defaultSettings: {},
  lmGhostOfRow: () => -1,
  lmGhostOfName: () => -1
};
ctx.window = ctx;
ctx.localStorage = makeStorage();
ctx.LMEvents = { _has() { return false; }, emit() { } };
ctx.document = { createElement() { created++; return { style: {} }; }, getElementById() { return null; }, body: { appendChild() { } } };
ctx.toastr = { info() { toasts++; } };
ctx.lmT = k => k;
ctx._lmTH = k => k;
ctx.application = { shortMassFormat: m => String(m), calculateMapSector: () => 'C3' };
vm.createContext(ctx);
vm.runInContext(mainAst.span('readLocalStorageJSON'), ctx);
vm.runInContext(mainAst.span('themePresets', 'defaultSettings'), ctx);
vm.runInContext(mainAst.span('defaultSettings', 'cimg2'), ctx);
vm.runInContext(mainAst.span('defaultmapsettings', 'profiles'), ctx);
/* render-backend-pref.js (loaded just after map-settings.js): lmFoldLegacySettings calls its lmFoldRenderBackend */
vm.runInContext(mainAst.span('_lmRenderBackend', 'window._lmCore_render_backend_pref'), ctx);
vm.runInContext('var profiles = [];', ctx);
vm.runInContext(mainAst.span('lmMultiboxControlledPlayer'), ctx);
/* lmSetFreeSpectate (lib-guard.js), the writer of isFreeSpectate that sendFreeSpectate calls */
vm.runInContext(sourcePaths.readStateTable(), ctx);
let activeSpect: unknown = null;
ctx.getActiveSpect = () => activeSpect;
const D = ctx.LM_SETTINGS_DEFAULTS!;

// ── no option: old values dropped quietly
check('no Click to follow option (nor the two older switches)',
  !('clickSpectate' in D) && !('lbClickSpectate' in D) && !('minimapClickSpectate' in D));
ctx._f = { clickSpectate: false, lbClickSpectate: true, minimapClickSpectate: 'true', showMass: true };
const changed = vm.runInContext('lmFoldLegacySettings(_f)', ctx);
check('fold: the three old keys are dropped, other values stay', changed === true &&
  !('clickSpectate' in ctx._f) && !('lbClickSpectate' in ctx._f) && !('minimapClickSpectate' in ctx._f) && ctx._f.showMass === true, JSON.stringify(ctx._f));
ctx._f = { showMass: false };
check('fold: a set without them is left as it is', vm.runInContext('lmFoldLegacySettings(_f)', ctx) === false && ctx._f.showMass === false);
{
  const app = vm.runInContext('({\n' + mainAst.span('loadSettings', 'exportSettings') + '\n})', ctx) as { loadSettings(): void };
  ctx.ogario = {};
  ctx.localStorage!.setItem('ogarioSettings', JSON.stringify(Object.assign({}, D, { clickSpectate: false })));
  app.loadSettings();
  const reSaved = JSON.parse(ctx.localStorage!.getItem('ogarioSettings')!) as Record<string, unknown>;
  check('load: an old save with Click to follow off loads without it, the save is rewritten without it',
    !('clickSpectate' in ctx.defaultmapsettings!) && !('clickSpectate' in reSaved));
  const impLoop = mainAst.block('_impS');
  const v = { ogarioSettings: { clickSpectate: true, lbClickSpectate: false } };
  (vm.runInContext('(function (importValue) {\n' + impLoop + '\n})', ctx) as (val: unknown) => void)(v);
  check('import: an old export\'s Click to follow is dropped', !('clickSpectate' in v.ogarioSettings) && !('lbClickSpectate' in v.ogarioSettings));
}

// ── the follows on the real LM methods
const NAMES = ['sendAction', 'createView', 'sendSpectate', '_lmSpawnEndsSpectate', 'sendFreeSpectate', 'sendPosition', 'translateX', 'translateY',
  'targetingLead', '_lmSpecLbGhost', '_lmSpecFree', '_lmSpecLbCheck', '_lmSpecLbHud', '_lmSpecCellPick', '_lmSpecCellPos', '_lmSpecCellStop', '_lmSpecCellHud', '_lmSpecFollowTop',
  '_lmSpecClickAt', 'getCursorPosition'];
const lmSrc = '({' + NAMES.filter(n => main.indexOf('\n        ' + n + '(', main.indexOf('    var LM = {')) > 0).map(n => method(n, '    var LM = {')).join(',\n') + '})';
/* who a ghost is (lmGhostRowLevel, lmGhostRowOf, lmGhostIsRow, lmGhostOfRow): the list's own rows */
vm.runInContext(mainAst.span('lmGhostRowLevel', 'LM_GHOST_ID_MIN'), ctx);
function makeLM(opts?: Record<string, unknown>): LMStub {
  const lm = vm.runInContext(lmSrc, ctx) as LMStub;
  const sent: (number | FakePoint)[] = [];
  Object.assign(lm, {
    socket: { readyState: 1, OPEN: 1, send(b: ArrayBufferLike) { sent.push(new Uint8Array(b)[0]); } }, connectionOpened: true, clientKey: 1, protocolKey: 7,
    isSocketOpen() { return true; }, _lmConnIs() { return true; },
    sendMessage(v: DataView) { const b = new Uint8Array(v.buffer); sent.push(b.length === 13 ? { x: v.getInt32(1, true), y: v.getInt32(5, true) } : b[0]); },
    play: false, isSpectateEnabled: false, isFreeSpectate: false, _isWorldSpectating: false, isLegendWorld: false,
    vector: [[0, 0], [1, 0]], vnr: 0, mapMinX: -7000, mapMaxX: 7000, mapMinY: -7000, mapMaxY: 7000,
    viewX: 0, viewY: 0, viewXTrue: 0, viewYTrue: 0, cursorX: 111, cursorY: 222,
    /* an opcode-69 list (rawX) with the board in effect when it came, no board since (lmGhostRowLevel 1) */
    ghostCells: [{ x: 1000, y: 2000, rawX: 1000, mass: 900 }, { x: -3000, y: 500, rawX: -3000, mass: 800 }, { x: 4000, y: -4000, rawX: 4000, mass: 700 }],
    leaderboard: [{ nick: 'a', id: 0 }, { nick: 'b', id: 0 }, { nick: 'c', id: 0 }],
    cells: [{ x: 300, y: 400, size: 100, nick: 'bob', color: '#f00' }, { x: 500, y: 400, size: 50, nick: 'bob', color: '#f00' }, { x: -900, y: -900, size: 80, nick: 'eve', color: '#0f0' }],
    indexedCells: {}, _connectSeq: 0, _lmGhostRowsSeq: 0, _lmGhostRowsNext: null, _lmGhostRowsBad: false
  }, opts || {});
  if (lm._lmGhostRows === undefined) lm._lmGhostRows = lm.leaderboard;
  lm.sent = sent;
  ctx.legendmod = lm; ctx.LM = lm;
  ctx.userBots = {};
  return lm;
}
const cursorOut = (lm: LMStub): FakePoint | undefined => { lm.sent.length = 0; lm._lmLastCursorAt = 0; lm.sendPosition(undefined, undefined, undefined, true); return lm.sent.find((e): e is FakePoint => typeof e === 'object'); };

{ // agar.io: the follow camera (Spectate), leaderboard mass click
  const lm = makeLM({ isSpectateEnabled: true });
  lm.targetingLead(2);
  check('leaderboard click in the follow camera: free spectate is switched on (Q, 18) and player #3 followed',
    lm.isFreeSpectate === true && lm._lmSpecLb === 2 && lm.sent.indexOf(18) >= 0, JSON.stringify([lm.isFreeSpectate, lm._lmSpecLb, lm.sent]));
  const c = cursorOut(lm);
  check('the cursor sent is that player (the server moves the free camera there)', c && c.x === 4000 && c.y === -4000, JSON.stringify(c));
  lm.sent.length = 0;
  lm.targetingLead(0);
  check('a click on another mass follows that one, without toggling free spectate off', lm._lmSpecLb === 0 && lm.isFreeSpectate === true && lm.sent.indexOf(18) < 0);
  lm.targetingLead(0);
  const c2 = cursorOut(lm);
  check('a second click on the same mass stops; the cursor is the mouse again', lm._lmSpecLb === null && c2 && c2.x === 111 && c2.y === 222, JSON.stringify(c2));
  lm.vnr = 1; /* Rotate map / mirrored teammate map: ghost cells are local coordinates */
  lm.targetingLead(1);
  const cm = cursorOut(lm);
  check('mirrored map: the followed player goes out in server coordinates', cm && cm.x === lm.translateX(-3000) && cm.y === 500, JSON.stringify(cm));
  lm.ghostCells.length = 1;
  cursorOut(lm);
  check('the followed leaderboard entry gone: the follow ends', lm._lmSpecLb === null);
  check('no "Following" label element is created', created === 0, created);
}
{ // REVISED 2026-11-28 (FM-02): a row's mass click and its follow are that row's player's ghost
  /* the list came with the board a b c, the next board shows b a c: ghosts 0 and 1 are each a or b
   * (lmGhostRowLevel 3), ghost 2 is c (2) */
  const R = (n: string): LbRow => ({ nick: n, id: 0 });
  const lm = makeLM({ isSpectateEnabled: true });
  lm.leaderboard = lm._lmGhostRowsNext = [R('b'), R('a'), R('c')];
  ctx.targetingLeadX = 'none';
  lm.targetingLead(0);
  check('the board moved since the list: a click on row 1 (b) targets nothing and follows nothing (ghost 0 may be a)',
    ctx.targetingLeadX === 'none' && lm._lmSpecLb == null && lm.isFreeSpectate === false, JSON.stringify([ctx.targetingLeadX, lm._lmSpecLb]));
  lm.targetingLead(2);
  check('the board moved since the list: row 3 (c, the same in both boards) is targeted and followed', (ctx.targetingLeadX as string | number) === 4000 && lm._lmSpecLb === 2);
  /* follow a (row 1 of a board a b c, the list of that board) */
  const lm2 = makeLM({ isSpectateEnabled: true });
  lm2.targetingLead(0);
  check('a followed (ghost 0)', lm2._lmSpecLb === 0 && cursorOut(lm2)?.x === 1000);
  /* a new list of the board b a c: a is ghost 1 now */
  lm2.leaderboard = lm2._lmGhostRows = [R('b'), R('a'), R('c')];
  lm2.ghostCells = [{ x: 5, y: 6, rawX: 5, mass: 950 }, { x: 1100, y: 2100, rawX: 1100, mass: 940 }, { x: 4000, y: -4000, rawX: 4000, mass: 700 }];
  const c1 = cursorOut(lm2);
  check('a new list with a at rank 2: the follow goes to his ghost (1), not to the rank-1 ghost of b', lm2._lmSpecLb === 1 && c1 && c1.x === 1100 && c1.y === 2100, JSON.stringify([lm2._lmSpecLb, c1]));
  /* the next board shows a b c again: ghosts 0 and 1 each a or b (3): a's last place is held */
  lm2.leaderboard = lm2._lmGhostRowsNext = [R('a'), R('b'), R('c')];
  const c2 = cursorOut(lm2);
  check('the board reorders after that list (his ghost not known): his last place is held, the follow goes on',
    lm2._lmSpecLb != null && c2 && c2.x === 1100 && c2.y === 2100, JSON.stringify([lm2._lmSpecLb, c2]));
  /* a new connection: nothing of the old one is his */
  lm2._connectSeq = 1; lm2._lmGhostRowsSeq = 1; lm2._lmGhostRows = lm2.leaderboard; lm2._lmGhostRowsNext = null;
  cursorOut(lm2);
  check('another connection (a new list, rows a b c): the old follow is not carried over (it ends)', lm2._lmSpecLb === null && lm2._lmSpecLbRow === null);
  /* the hotkey (a rank of the list, no row) after a click follow: the rank, not the old row */
  const lm3 = makeLM({ isSpectateEnabled: true });
  lm3.targetingLead(1);
  lm3._lmSpecLb = 2; lm3._lmSpecLbRow = null;
  check('a rank follow (the hotkey, no row) follows that ghost', cursorOut(lm3)?.x === 4000 && lm3._lmSpecLb === 2);
  /* the cell follow out of view: the ghost the list's rows name so, not the current board's row of its rank */
  const lm4 = makeLM({ isSpectateEnabled: true, isFreeSpectate: true, cells: [] });
  lm4._lmSpecCell = { nick: 'b', color: '#0f0', x: 0, y: 0, at: Date.now() };
  lm4.leaderboard = lm4._lmGhostRowsNext = [R('a'), R('c'), R('b')];
  lm4._lmSpecCellPos();
  check('cell follow out of view: the board moved (b now at rank 3): not ghost 2 (c\'s), b\'s ghost not known: holds', lm4._lmSpecCell && lm4._lmSpecCell.x === 0);
  lm4._lmGhostRowsNext = null; lm4.leaderboard = lm4._lmGhostRows!;
  lm4._lmSpecCellPos();
  check('cell follow out of view: no board since the list: b\'s ghost (1)', lm4._lmSpecCell && lm4._lmSpecCell.x === -3000);
}
{ // REVISED 2026-11-28 (FM-R01, FM-R02, FM-R06, FM-R07): a follow is a player's, never a rank's, a hint's or a first match's
  const R = (n: string, id?: number): LbRow => ({ nick: n, id: id || 0 });
  /* FM-R01: two ghosts of one nick and id 0 (two players X: agar.io gives most rows id 0) */
  const dup = makeLM({ isSpectateEnabled: true, leaderboard: [R('X'), R('X'), R('c')] });
  const of = (lm: LMStub, row: LbRow, h?: number): number => ctx.lmGhostOfRow(lm, row, h);
  check('two ghosts of one row (X, id 0): not known (-2) without a hint, with hint 0, with hint 1',
    of(dup, R('X')) === -2 && of(dup, R('X'), 0) === -2 && of(dup, R('X'), 1) === -2, [of(dup, R('X')), of(dup, R('X'), 0), of(dup, R('X'), 1)].join());
  check('  ... the one ghost of row c whatever the hint (a wrong one, none)', of(dup, R('c'), 0) === 2 && of(dup, R('c')) === 2 && of(dup, R('c'), 7) === 2);
  const rev = makeLM({ isSpectateEnabled: true, leaderboard: [R('c'), R('X'), R('X')] });
  rev.ghostCells.reverse();
  check('  ... the list in another order: the same answers', of(rev, R('X'), 1) === -2 && of(rev, R('c'), 1) === 0);
  const senDup = makeLM({ isSpectateEnabled: true, leaderboard: [R('a', 5), R('b', 6)],
    ghostCells: [{ x: 10, y: 20, name: 'a', cid: 5, mass: 0 }, { x: 30, y: 40, name: 'a', cid: 5, mass: 0 }, { x: 50, y: 60, name: 'b', cid: 6, mass: 0 }] });
  check('Senpa: two records of one client: not known (-2), with or without a hint; another client found by its id',
    of(senDup, R('a', 5), 0) === -2 && of(senDup, R('a', 5), 1) === -2 && of(senDup, R('b', 6), 0) === 2);
  ctx.legendmod = ctx.LM = dup; /* targetingLead is of window.legendmod */
  dup.targetingLead(0);
  dup.ghostCells[0].x = 1500; dup.ghostCells[1].x = -2500;
  const cd = cursorOut(dup);
  check('following one X: the two X ghosts move, the last known place is held (no jump to either X)', dup._lmSpecLb != null && cd && cd.x === 1000 && cd.y === 2000, JSON.stringify([dup._lmSpecLb, cd]));
  /* FM-R02: the click toggles by the player followed, not by the rank */
  dup.targetingLead(1);
  check('a click on the other X follows that one (one nick is no proof of one player)', dup._lmSpecLb === 1 && dup._lmSpecLbPt!.x === -2500, JSON.stringify([dup._lmSpecLb, dup._lmSpecLbPt]));
  const ab = (): LMStub => makeLM({ isSpectateEnabled: true, leaderboard: [R('Alpha'), R('Beta'), R('c')] });
  /* a new list and its board Beta Alpha c, before a frame refreshed the follow (still index 0) */
  const swap = (lm: LMStub): void => {
    lm.leaderboard = lm._lmGhostRows = [R('Beta'), R('Alpha'), R('c')];
    lm.ghostCells = [{ x: 7, y: 8, rawX: 7, mass: 990 }, { x: 1100, y: 2100, rawX: 1100, mass: 980 }, { x: 4000, y: -4000, rawX: 4000, mass: 700 }];
  };
  const la = ab();
  la.targetingLead(0); swap(la);
  la.targetingLead(0);
  const ca = cursorOut(la);
  check('following Alpha, the board becomes Beta Alpha: a click on Beta (rank 1, Alpha\'s old one) follows Beta, not a stop',
    la._lmSpecLb === 0 && la._lmSpecLbRow && la._lmSpecLbRow.nick === 'Beta' && ca && ca.x === 7, JSON.stringify([la._lmSpecLb, la._lmSpecLbRow, ca]));
  const lb2 = ab();
  lb2.targetingLead(0); swap(lb2);
  lb2.targetingLead(1);
  check('following Alpha, Alpha moves to rank 2: a click on Alpha stops', lb2._lmSpecLb === null && lb2._lmSpecLbRow === null, JSON.stringify([lb2._lmSpecLb, lb2._lmSpecLbRow]));
  const lc = ab();
  lc.targetingLead(0);
  lc._connectSeq = 1; lc._lmGhostRowsSeq = 1;
  lc.targetingLead(0);
  check('another connection: a click on that rank\'s player follows him anew (the old follow is not his)', lc._lmSpecLb === 0 && lc._lmSpecLbSeq === 1);
  const lh = ab();
  lh.targetingLead(1); lh._lmSpecLb = 2; lh._lmSpecLbRow = lh._lmSpecLbPt = null; /* the hotkey's rank follow */
  lh.targetingLead(2);
  check('the hotkey\'s rank follow: a click on that rank\'s player stops, as before', lh._lmSpecLb === null);
  lh._lmSpecLb = 2; lh._lmSpecLbRow = null;
  lh.targetingLead(0);
  check('  ... a click on another rank follows that player (by his row)', lh._lmSpecLb === 0 && (lh._lmSpecLbRow as LbRow | null)?.nick === 'Alpha');
  /* FM-R06: the cell follow out of view takes a ghost of that nick only when it is the one */
  const realNow = Date.now; let clock = realNow();
  Date.now = () => clock;
  try {
    const cf = makeLM({ isSpectateEnabled: true, isFreeSpectate: true, cells: [], leaderboard: [R('b'), R('b'), R('c')] });
    cf._lmSpecCell = { nick: 'b', color: '#0f0', x: 5, y: 6, at: clock };
    cf._lmSpecCellPos();
    check('cell follow out of view, two ghosts named b: the last spot is held (not the first b of the list)', cf._lmSpecCell && cf._lmSpecCell.x === 5 && cf._lmSpecCell.y === 6);
    cf.ghostCells.reverse(); cf._lmSpecCellPos();
    check('  ... the list in another order: held the same', cf._lmSpecCell && cf._lmSpecCell.x === 5);
    clock += 10000; cf._lmSpecCellPos();
    check('  ... held while either may be his (10 s, no jump, no end)', cf._lmSpecCell && cf._lmSpecCell.x === 5);
    cf.ghostCells.reverse(); cf.leaderboard = cf._lmGhostRows = [R('b'), R('a'), R('c')];
    cf._lmSpecCellPos();
    check('  ... one ghost named b: followed', cf._lmSpecCell && cf._lmSpecCell.x === 1000 && cf._lmSpecCell.y === 2000);
    cf.cells = [{ x: 300, y: 400, size: 100, nick: 'b', color: '#0f0' }];
    cf._lmSpecCellPos();
    check('  ... his cell in view again: the live follow (its centre)', cf._lmSpecCell && cf._lmSpecCell.x === 300);
    cf.cells = []; cf.leaderboard = cf._lmGhostRows = [R('a'), R('d'), R('c')];
    clock += 1000; cf._lmSpecCellPos();
    const kept = !!cf._lmSpecCell;
    clock += 1500; cf._lmSpecCellPos();
    check('  ... no ghost named b: the last spot held for 2 s, then the follow ends', kept && cf._lmSpecCell === null);
    const cs = makeLM({ isSpectateEnabled: true, isFreeSpectate: true });
    const pk = cs._lmSpecCellPick(320, 410);
    cs._connectSeq = 1;
    check('cell follow: another connection ends it (that nick is someone else there)', pk && cs._lmSpecCellPos() === null && cs._lmSpecCell === null);
    check('the helper is shared (window.lmGhostOfName, for the director)', typeof ctx.window!.lmGhostOfName === 'function' && ctx.lmGhostOfName(dup, 'X') === -2 && ctx.lmGhostOfName(dup, 'c') === 2 && ctx.lmGhostOfName(dup, 'zz') === -1);
  } finally { Date.now = realNow; }
  /* FM-R07: Rotate Map (the real _retranslateAllOnFlip) while a follow holds a spot: the cursor sent
   * (real sendPosition) stays on the same server point */
  const F = vm.runInContext('({ deathLocations: [],\n' + method('_retranslateAllOnFlip') + '\n})', ctx) as { _retranslateAllOnFlip(a: number, b: number, v: number[]): void };
  const rl = makeLM({ isSpectateEnabled: true });
  rl.targetingLead(0);
  rl.leaderboard = rl._lmGhostRowsNext = [R('b'), R('a'), R('c')]; /* a's ghost not known: his last place */
  const r0 = cursorOut(rl);
  F._retranslateAllOnFlip(0, 0, [1, 0]); rl.vnr = 1;
  const r1 = cursorOut(rl);
  check('Rotate Map while the leaderboard follow holds his last place: the same server point is sent', r0 && r1 && r0.x === 1000 && r1.x === r0.x && r1.y === r0.y, JSON.stringify([r0, r1]));
  const rc = makeLM({ isSpectateEnabled: true, isFreeSpectate: true, cells: [] });
  rc._lmSpecCell = { nick: 'zed', color: '#00f', x: 1234, y: -500, at: Date.now() };
  const q0 = cursorOut(rc);
  rc.vector = [[0, 0], [1, 1]];
  F._retranslateAllOnFlip(0, 0, [1, 1]); rc.vnr = 1;
  const q1 = cursorOut(rc);
  check('Rotate Map while the cell follow holds the last centre: the same server point is sent', q0 && q1 && q0.x === 1234 && q1.x === q0.x && q1.y === q0.y, JSON.stringify([q0, q1]));
}
{ // a player cell click
  const lm = makeLM({ isSpectateEnabled: true });
  check('cell click on empty space in the follow camera: nothing happens (no free spectate)', lm._lmSpecCellPick(3000, 3000) === null && lm.isFreeSpectate === false && lm.sent.length === 0);
  const t = lm._lmSpecCellPick(320, 410);
  check('cell click on a player in the follow camera: free spectate on, that player followed',
    t && t.nick === 'bob' && lm.isFreeSpectate === true && lm._lmSpecCell === t && lm.sent.indexOf(18) >= 0, JSON.stringify([t, lm.isFreeSpectate, lm.sent]));
  const c = cursorOut(lm);
  /* mass-weighted centre of bob's two cells: (300*1e4 + 500*2500) / 12500 = 340 */
  check('the cursor sent is the mass-weighted centre of its cells', c && c.x === 340 && c.y === 400, JSON.stringify(c));
  lm._lmSpecLb = 1; lm._lmSpecCellPick(-900, -900);
  check('a click on another player follows that one (one follow at a time)', lm._lmSpecCell && lm._lmSpecCell.nick === 'eve' && lm._lmSpecLb === null);
  lm._lmSpecCellPick(3000, 3000);
  check('in free spectate a click on empty space stops', lm._lmSpecCell === null && lm.isFreeSpectate === true);
  check('still no label element', created === 0, created);
}
{ // Expanding Land World Spectate
  const lm = makeLM({ isLegendWorld: true, _isWorldSpectating: true, _worldSpecPanX: 50, _worldSpecPanY: 50 });
  lm.targetingLead(0);
  check('Expanding Land World Spectate: a leaderboard click goes to free spectate (Spectate 1, then Q 18) and follows',
    JSON.stringify(lm.sent) === '[1,18]' && lm.isFreeSpectate === true && lm._isWorldSpectating === false && lm._lmSpecLb === 0, JSON.stringify([lm.sent, lm.isFreeSpectate, lm._isWorldSpectating]));
  const lm2 = makeLM({ isLegendWorld: true, _isWorldSpectating: true });
  check('World Spectate: a player cell click does the same', !!lm2._lmSpecCellPick(300, 400) && JSON.stringify(lm2.sent) === '[1,18]' && lm2.isFreeSpectate === true, JSON.stringify(lm2.sent));
  /* the free camera starts at the biggest player and travels to the clicked one: the follow is held
   * while it is on the way (it ended after 2 s), and ends 2 s after the camera stops short of it */
  const lm3 = makeLM({ isLegendWorld: true, _isWorldSpectating: true });
  const realNow = Date.now; let clock = realNow();
  Date.now = () => clock;
  try {
    lm3._lmSpecCellPick(-900, -900);
    lm3.cells = []; lm3.leaderboard = []; lm3.viewXTrue = 6000; lm3.viewYTrue = 6000;
    let held = true;
    for (let k = 0; k < 20; k++) {
      clock += 1000; lm3.viewXTrue -= 300; lm3.viewYTrue -= 300;
      const c = cursorOut(lm3);
      if (!lm3._lmSpecCell || !c || c.x !== -900 || c.y !== -900) held = false;
    }
    check('World Spectate cell follow: held while the camera travels there for 20 s (the cursor stays on that player)', held && !!lm3._lmSpecCell, JSON.stringify(lm3._lmSpecCell));
    clock += 1000; lm3._lmSpecCellPos();
    clock += 1500; lm3._lmSpecCellPos();
    check('camera stopped short and the player not there: the follow ends 2 s later', lm3._lmSpecCell === null);
  } finally { Date.now = realNow; }
}
{ // other protocols: one free spectate, not toggled back off
  const sig = makeLM({ isSpectateEnabled: true, serverType: 'sigmally', sigOpcodeMap: { 1: 101, 18: 118, 19: 119 } });
  sig.targetingLead(1);
  check('Sigmally: the click ends in free spectate (18 + 19 sent once) and follows', sig.isFreeSpectate === true && sig._lmSpecLb === 1 && JSON.stringify(sig.sent) === '[118,119]', JSON.stringify(sig.sent));
  /* the delayed 19 goes only to the socket of its 18: a reconnect or server change in the 100 ms sends nothing */
  const later: (() => void)[] = [], st = ctx.setTimeout;
  ctx.setTimeout = (fn: () => void) => { later.push(fn); return later.length; };
  try {
    const s1 = makeLM({ serverType: 'sigmally', sigOpcodeMap: { 18: 118, 19: 119 }, _connectSeq: 3 });
    s1.sendFreeSpectate(); s1._connectSeq = 4; later.splice(0).forEach((fn) => fn());
    const s2 = makeLM({ serverType: 'sigmally', sigOpcodeMap: { 18: 118, 19: 119 }, _connectSeq: 3 });
    s2.sendFreeSpectate(); later.splice(0).forEach((fn) => fn());
    check('Sigmally free spectate: the 19 after a reconnect within 100 ms is dropped, on the same socket it goes',
      JSON.stringify(s1.sent) === '[118]' && JSON.stringify(s2.sent) === '[118,119]', JSON.stringify([s1.sent, s2.sent]));
  } finally { ctx.setTimeout = st; }
  /* Senpa's minimap list: each record names its player's client (cid: his board row's id) */
  const sen = makeLM({ isSpectateEnabled: true, serverType: 'senpa', leaderboard: [{ nick: 'a', id: 5 }, { nick: 'b', id: 6 }],
    ghostCells: [{ x: 10, y: 20, name: 'a', cid: 5, mass: 0 }, { x: 30, y: 40, name: 'b', cid: 6, mass: 0 }] });
  sen.targetingLead(1);
  check('Senpa: free roam mode (1) and the follow', sen.isFreeSpectate === true && sen._senpaSpecMode === 1 && sen._lmSpecLb === 1);
  /* FM-R03: the records in another order than the board: the click finds the record of the row's client */
  const sen2 = makeLM({ isSpectateEnabled: true, serverType: 'senpa', leaderboard: [{ nick: 'a', id: 5 }, { nick: 'b', id: 6 }],
    ghostCells: [{ x: 30, y: 40, name: 'b', cid: 6, mass: 0 }, { x: 10, y: 20, name: 'a', cid: 5, mass: 0 }] });
  sen2.targetingLead(0);
  const cs2 = sen2._lmSpecLbGhost(); /* the point the follow steers to */
  check('Senpa, records reordered: a click on row 1 (a) targets and follows the record of a (index 1)', (ctx.targetingLeadX as string | number) === 10 && sen2._lmSpecLb === 1 && cs2 && cs2.x === 10 && cs2.y === 20, JSON.stringify([sen2._lmSpecLb, cs2]));
  check('the core shares lmGhostOfRow with the director', typeof ctx.window!.lmGhostOfRow === 'function');
}
{ // when nothing may happen
  let lm = makeLM({});
  lm.targetingLead(0); lm._lmSpecCellPick(300, 400);
  check('not spectating (menu, Game Over): no spectate packet, no follow', lm.sent.length === 0 && lm._lmSpecLb == null && !lm._lmSpecCell);
  lm = makeLM({ play: true, isSpectateEnabled: true });
  lm.targetingLead(0);
  check('playing: the leaderboard click only targets (no follow, no packet)', lm.sent.length === 0 && lm._lmSpecLb == null && (ctx.targetingLeadX as string | number) === 1000);
  lm = makeLM({ isSpectateEnabled: true });
  ctx.multiboxPlayerEnabled = 1; activeSpect = {};
  lm.targetingLead(0); lm._lmSpecCellPick(300, 400);
  check('a multibox unit plays on: the main connection does not switch to free spectate', lm.sent.length === 0 && lm.isFreeSpectate === false && lm._lmSpecLb == null);
  ctx.multiboxPlayerEnabled = 0; activeSpect = null;
  lm.isFreeSpectate = true; lm._lmSpecLb = 1;
  lm._lmSpawnEndsSpectate(); cursorOut(lm);
  check('a spawn ends the follow', lm._lmSpecLb === null);
}
{ // the hotkey "follow next leaderboard player" (real hotkeysCommand.js)
  interface HotkeyCtx {
    console: Console;
    Object: ObjectConstructor;
    String: StringConstructor;
    Array: ArrayConstructor;
    JSON: JSON;
    Math: Math;
    lmT: (k: string) => string;
    textLanguage: Record<string, unknown>;
    chatCommand: Record<string, unknown>;
    application: Record<string, unknown>;
    toastr: { info(): void };
    $: () => { trigger(): void; val(): string };
    window?: HotkeyCtx;
    hotkeysCommand?: Record<string, { keyDown(): void }>;
    legendmod?: LMStub;
  }
  const hctx: HotkeyCtx = { console, Object, String, Array, JSON, Math, lmT: k => k, textLanguage: {}, chatCommand: {}, application: {}, toastr: { info() { toasts++; } }, $: () => ({ trigger() { }, val() { return ''; } }) };
  hctx.window = hctx;
  vm.createContext(hctx);
  vm.runInContext(hkSrc, hctx);
  const hk = hctx.hotkeysCommand!['hk-specNextTop'];
  const lm = makeLM({ isSpectateEnabled: true });
  hctx.legendmod = lm;
  toasts = 0;
  hk.keyDown();
  check('hotkey in the follow camera: free spectate on, the top player followed', lm.isFreeSpectate === true && lm._lmSpecLb === 0, JSON.stringify([lm.isFreeSpectate, lm._lmSpecLb]));
  hk.keyDown(); hk.keyDown(); hk.keyDown();
  check('hotkey steps through the leaderboard and wraps around', lm._lmSpecLb === 0 && lm.isFreeSpectate === true);
  check('hotkey shows no "Following #N" / "Free spectate first" toast', toasts === 0, toasts);
  const lm2 = makeLM({});
  hctx.legendmod = lm2;
  hk.keyDown();
  check('hotkey when not spectating: nothing', lm2.sent.length === 0 && lm2._lmSpecLb == null);
  const ids = Object.keys(hctx.hotkeysCommand!);
  /* the spectator director hotkeys were deleted by the owner (commit 272832369 "remove unused
   * hotkeys"); the director module itself stays loaded (checked below) */
  check('hotkeys: the spectator director commands are gone (owner, 272832369), no camera lock',
    ['hk-director', 'hk-dirAuto', 'hk-dirBroadcast', 'hk-dirWatchNext', 'hk-dirWatchPrev', 'hk-dirWatchAdd', 'hk-dirMarkSave', 'hk-dirMark1', 'hk-dirMark5'].every(id => ids.indexOf(id) < 0) && ids.indexOf('hk-cameraLock') < 0);
  /* the Full Map and in-game spectator mode hotkeys stay; the in-game spectator toggle / private minimap /
   * targeting / quit / teammate names / transparent skins hotkeys remain deleted */
  check('hotkeys: Full Map and in-game spectator mode stay; the 9 removed hotkeys are gone',
    ids.indexOf('hk-showSpectator') >= 0 && ids.indexOf('hk-ingameSpectatorMode') >= 0 && ['hk-showIngameSpectator', 'hk-privateMiniMap', 'hk-cancelTargeting', 'hk-changeTarget', 'hk-showTargeting', 'hk-setTargeting', 'hk-quitGame', 'hk-hideTeammatesNames', 'hk-transparentSkins'].every(id => ids.indexOf(id) < 0));
  check('hotkeys: the previous server command is gone', ids.indexOf('hk-prevServer') < 0);
  const rs = main.indexOf('function lmRenameOldHotkeys(map) {'), re = main.indexOf('\n}', rs);
  const rctx: { JSON: JSON; Object: ObjectConstructor; String: StringConstructor; lmRenameOldHotkeys?: (m: Record<string, string>) => boolean } = { JSON, Object, String };
  vm.createContext(rctx);
  vm.runInContext(main.slice(rs, re + 2), rctx);
  /* the director hotkeys (owner, commit 272832369) and the 9 removed hotkeys keep their saved keys
   * free again; Full Map, in-game spectator mode and the others stay */
  const map: Record<string, string> = { D: 'hk-director', A: 'hk-dirAuto', B: 'hk-dirBroadcast', N: 'hk-dirWatchNext', P: 'hk-dirWatchPrev', W: 'hk-dirWatchAdd', S: 'hk-dirMarkSave', '1': 'hk-dirMark1', '5': 'hk-dirMark5', L: 'hk-cameraLock', Q: 'hk-feed', T: 'hk-specNextTop', R: 'hk-prevServer',
    O: 'hk-showSpectator', I: 'hk-showIngameSpectator', K: 'hk-privateMiniMap', G: 'hk-changeTarget', F: 'hk-quitGame', J: 'hk-ingameSpectatorMode' };
  check('saved keys on camera lock, the previous server, the director, private minimap, targeting and quit hotkeys are free again; Full Map, in-game spectator mode and the others stay', rctx.lmRenameOldHotkeys!(map) === true &&
    JSON.stringify(map) === JSON.stringify({ Q: 'hk-feed', T: 'hk-specNextTop', O: 'hk-showSpectator', J: 'hk-ingameSpectatorMode' }));
  const exp = vm.runInContext('LM_EXPORT_KEYS', (() => { const c = { console }; vm.createContext(c); vm.runInContext(mainAst.symbol('LM_EXPORT_KEYS'), c); return c; })()) as { key: string }[];
  check('settings export: the director configuration and bookmarks again (not its watchlist)', exp.some(e => e.key === 'lm-director') && exp.some(e => e.key === 'lm-director-bookmarks') && !exp.some(e => e.key === 'lm-director-watch'));
  check('the director module is loaded again', main.indexOf("'https://www.legendmod.ml/LMexpress/modules/director.js?v='") >= 0 && fs.existsSync(_lmResolvePath('ogario/modules/' + 'director.js')));
  check('startup: the director\'s saved data is no longer deleted', !main.split(/\r?\n/).some(l => l.indexOf("'lm-director-watch'") >= 0 && l.indexOf('removeItem') >= 0));
}
{ // Expanding Land minimap click, with the real defaults (no option to turn on)
  const app = vm.runInContext('({' + method('_lmMmSpecPE') + ',' + method('_lmMmSpecClick') + '})', ctx) as {
    _lmMmSpecPE(): void;
    miniMap?: { width: number; height: number; getBoundingClientRect(): { left: number; top: number; width: number; height: number } };
  };
  const listeners: Record<string, (ev: { clientX: number; clientY: number }) => void> = {}, st: { pe?: string | undefined } = {};
  const mm = { style: { getPropertyPriority: () => '', set pointerEvents(v: string | undefined) { st.pe = v; }, get pointerEvents() { return st.pe; }, cursor: '' }, addEventListener(t: string, f: (ev: { clientX: number; clientY: number }) => void) { listeners[t] = f; } };
  ctx.document = { getElementById: (id: string) => (id === 'minimap-hud' ? mm : null), createElement() { created++; return { style: {} }; } };
  const lm = makeLM({ isLegendWorld: true, _isWorldSpectating: true, mapSize: 10000, mapMinX: -5000, mapMaxX: 5000, mapMinY: -5000, mapMaxY: 5000, viewX: 500, viewY: -200 });
  ctx.ogario = { mapOffsetFixed: true, mapOffsetX: 0, mapOffsetY: 0 };
  ctx.defaultSettings.miniMapWidth = 218; ctx.defaultSettings.miniMapTop = 0;
  app.miniMap = { width: 218, height: 218, getBoundingClientRect: () => ({ left: 0, top: 0, width: 218, height: 218 }) };
  app._lmMmSpecPE();
  check('World Spectate on Expanding Land: the minimap takes the mouse (no option needed)', st.pe === 'auto' && typeof listeners.click === 'function', st.pe);
  /* world (2000, 3000) is at 9.5 + 2000 * 200 / 10000 = 49.5, 9.5 + 60 = 69.5 on the minimap */
  if (listeners.click) listeners.click({ clientX: 49.5, clientY: 69.5 });
  check('a minimap click moves the World Spectate camera there', Math.abs(lm._worldSpecPanX! - 1500) < 1e-6 && Math.abs(lm._worldSpecPanY! - 3200) < 1e-6, [lm._worldSpecPanX, lm._worldSpecPanY].join(','));
  lm._isWorldSpectating = false;
  app._lmMmSpecPE();
  check('out of World Spectate the minimap lets the mouse through again', st.pe === '');
}

{ // a phone tap on a cell: the real tap handlers of LMmobile.js feed the desktop click path
  const mob = fs.readFileSync(path.join(root, 'LMmobile', 'LMmobile.js'), 'utf8');
  const i = mob.indexOf('        var TAP_MOVE = '), j = mob.indexOf('PINCH-TO-ZOOM', i);
  check('LMmobile.js has the tap to follow handlers', i > 0 && j > i);
  ctx._ovVisible = false;
  ctx.$ = () => ({ is: () => !!ctx._ovVisible });
  ctx.innerWidth = 1000; ctx.innerHeight = 500;
  interface TouchStub { identifier: number; clientX: number; clientY: number }
  interface TouchEvStub { target: { tagName: string; closest(s: string): unknown }; cancelable: boolean; changedTouches: TouchStub[]; touches: unknown[]; preventDefault(): void }
  const L: Record<string, ((ev: TouchEvStub) => void)[]> = {};
  const canvas = { tagName: 'CANVAS', closest: () => null, addEventListener(t: string, f: (ev: TouchEvStub) => void) { (L[t] = L[t] || []).push(f); } };
  interface MobileCtx {
    Math: Math;
    Date: DateConstructor;
    window: ClickFollowCtx;
    canvas: typeof canvas;
    chatOn: boolean;
    joyZone: unknown;
    JR: number;
    prefs: { fixedJoystick: boolean };
    tById(list: TouchStub[], id: number): TouchStub | null;
  }
  const mctx: MobileCtx = { Math, Date, window: ctx, canvas, chatOn: false, joyZone: null, JR: 55, prefs: { fixedJoystick: false },
    tById(list: TouchStub[], id: number) { for (let k = 0; k < list.length; k++) if (list[k].identifier === id) return list[k]; return null; } };
  vm.createContext(mctx);
  vm.runInContext(i > 0 ? mob.slice(i, mob.lastIndexOf('/*', j)) : '', mctx);
  const realNow = Date.now; let clock = 1e6;
  Date.now = () => clock;
  let prevented = 0;
  interface FireOpts { id?: number | undefined; touches?: number | undefined; target?: { tagName: string; closest(s: string): unknown } | undefined }
  const fire = (type: string, x: number, y: number, o?: FireOpts): void => {
    const opts = o || {};
    const tt = { identifier: opts.id || 0, clientX: x, clientY: y };
    const n = opts.touches != null ? opts.touches : (type === 'touchstart' || type === 'touchmove' ? 1 : 0);
    const ev: TouchEvStub = { target: opts.target || canvas, cancelable: true, changedTouches: [tt], touches: new Array(n), preventDefault() { prevented++; } };
    (L[type] || []).forEach(f => f(ev));
  };
  interface TapOpts { ms?: number; moveTo?: [number, number]; endAt?: [number, number]; target?: { tagName: string; closest(s: string): unknown }; left?: number }
  const tap = (x: number, y: number, o?: TapOpts): void => {
    const opts = o || {}; prevented = 0;
    fire('touchstart', x, y, { target: opts.target });
    clock += opts.ms || 80;
    if (opts.moveTo) fire('touchmove', opts.moveTo[0], opts.moveTo[1], { target: opts.target });
    const e = opts.endAt || [x, y];
    fire('touchend', e[0], e[1], { target: opts.target, touches: opts.left || 0 });
    clock += 1000;
  };
  /* the screen centre (500, 250) is world (0, 0) at scale 1: bob's big cell (300, 400) is at screen
   * (800, 650), eve (-900, -900) at (-400, -650) */
  const phone = (o: Record<string, unknown>): LMStub => makeLM(Object.assign({ canvasWidth: 1000, canvasHeight: 500, viewScale: 1, viewX: 0, viewY: 0 }, o));
  try {
    let lm = phone({ isSpectateEnabled: true });
    tap(803, 646);
    check('phone, follow camera: a short tap on a player cell switches to free spectate and follows it (the desktop click path)',
      lm.isFreeSpectate === true && !!lm._lmSpecCell && lm._lmSpecCell.nick === 'bob' && lm.sent.indexOf(18) >= 0 && prevented === 1,
      JSON.stringify([lm.isFreeSpectate, lm._lmSpecCell, lm.sent, prevented]));
    const c = cursorOut(lm);
    check('the cursor sent is that player', c && c.x === 340 && c.y === 400, JSON.stringify(c));
    tap(-400, -650);
    check('a tap on another player follows that one', !!lm._lmSpecCell && lm._lmSpecCell.nick === 'eve', JSON.stringify(lm._lmSpecCell));
    tap(2500, 2250);
    check('a tap on empty space stops the follow (as a desktop click), free spectate stays', lm._lmSpecCell === null && lm.isFreeSpectate === true);

    lm = phone({ isSpectateEnabled: true });
    tap(800, 650, { moveTo: [840, 650], endAt: [800, 650] });
    /* a touch that was no tap blocks the browser's emulated left click (it ran the desktop click follow) */
    check('a drag (40 px, back to the start) never follows, its emulated click is blocked', !lm._lmSpecCell && lm.isFreeSpectate === false && lm.sent.length === 0 && prevented === 1);
    tap(800, 650, { endAt: [815, 650] });
    check('lifted 15 px away: no follow, its emulated click is blocked', !lm._lmSpecCell && lm.isFreeSpectate === false && prevented === 1);
    tap(800, 650, { ms: 600 });
    check('a long press (600 ms) never follows, its emulated click is blocked', !lm._lmSpecCell && lm.isFreeSpectate === false && prevented === 1);
    prevented = 0;
    fire('touchstart', 800, 650); fire('touchstart', 600, 300, { id: 1, touches: 2 }); clock += 50;
    fire('touchend', 800, 650, { touches: 1 }); fire('touchend', 600, 300, { id: 1, touches: 0 });
    check('a pinch (two fingers) never follows', !lm._lmSpecCell && lm.isFreeSpectate === false && prevented === 1);
    tap(800, 650, { left: 1 });
    check('another finger still down (a thumb on a button) when lifted: no follow', !lm._lmSpecCell && lm.isFreeSpectate === false && prevented === 0);
    tap(800, 650, { target: { tagName: 'DIV', closest: () => null } });
    check('a touch on a button or the joystick ring (not the canvas) never follows', !lm._lmSpecCell && lm.isFreeSpectate === false);
    mctx.prefs.fixedJoystick = true;
    lm.cells.push({ x: -300, y: 100, size: 100, nick: 'joy', color: '#00f' }); /* screen (200, 350): the fixed joystick */
    tap(200, 350);
    check('a tap on the fixed joystick never follows, its emulated click is blocked', !lm._lmSpecCell && lm.isFreeSpectate === false && prevented === 1);
    tap(800, 650);
    check('with a fixed joystick a tap elsewhere still follows', !!lm._lmSpecCell && lm._lmSpecCell.nick === 'bob');
    mctx.prefs.fixedJoystick = false;

    lm = phone({ play: true, cursorX: 111, cursorY: 222 });
    tap(800, 650);
    check('playing: a tap changes nothing (no follow, nothing sent, cursor kept, the touch not consumed)',
      !lm._lmSpecCell && lm.isFreeSpectate === false && lm.sent.length === 0 && lm.cursorX === 111 && lm.cursorY === 222 && prevented === 0);
    tap(800, 650, { ms: 600 });
    check('playing: a long press is not consumed either', prevented === 0);
    lm = phone({ cursorX: 111, cursorY: 222 });
    tap(800, 650);
    check('not spectating: a tap changes nothing', !lm._lmSpecCell && lm.sent.length === 0 && lm.cursorX === 111 && prevented === 0);
    lm = phone({ isSpectateEnabled: true });
    ctx._ovVisible = true; tap(800, 650); ctx._ovVisible = false;
    check('menu open: a tap changes nothing', !lm._lmSpecCell && lm.isFreeSpectate === false && prevented === 0);
    mctx.chatOn = true; tap(800, 650); mctx.chatOn = false;
    check('chat box open: the tap only closes it, no follow', !lm._lmSpecCell && lm.isFreeSpectate === false);

    lm = phone({ isLegendWorld: true, _isWorldSpectating: true });
    tap(800, 650);
    check('Expanding Land World Spectate: a tap on a player goes to free spectate (Spectate 1, then Q 18) and follows',
      JSON.stringify(lm.sent) === '[1,18]' && lm.isFreeSpectate === true && !!lm._lmSpecCell && lm._lmSpecCell.nick === 'bob', JSON.stringify(lm.sent));

    /* the desktop left click runs the same helper with the mouse cursor */
    lm = phone({ isSpectateEnabled: true, cursorX: -900, cursorY: -900 });
    check('desktop: a canvas click follows the cell under the mouse cursor', lm._lmSpecClickAt(canvas) === true && !!lm._lmSpecCell && lm._lmSpecCell.nick === 'eve');
    lm = phone({ isSpectateEnabled: true, cursorX: -900, cursorY: -900 });
    const hudCanvas = { tagName: 'CANVAS', closest: (s: string) => (s.indexOf('.hud') >= 0 ? {} : null) };
    check('desktop: a click on a HUD canvas is not taken', lm._lmSpecClickAt(hudCanvas) === false && !lm._lmSpecCell);
  } finally { Date.now = realNow; }
}

{ // AM-3: World Spectate with an Expanding Land address typed while connected to agar.io
  const head = '$(document).on("click", ".btn-full-map-spec", function () {';
  const body = cut(head, "/* agar.io's own key handler is not installed").slice(head.length);
  const click = new Function('legendmod', 'app', '$', 'core', 'WebSocket', 'window', 'lmSetFreeSpectate', body) as (
    lm: Record<string, unknown>, app: { hideMenu(): void }, $: (s: string) => { val(): string }, core: { connect(u: string): void }, ws: { CLOSING: number; CLOSED: number }, win: Record<string, unknown>,
    setFree: unknown
  ) => void;
  /* lmSetFreeSpectate (lib-guard.js, run in ctx above): World Spectate ends free spectate through it */
  const setFree: unknown = vm.runInContext('lmSetFreeSpectate', ctx);
  const run = (conn: { ws: string; type: string }, typedWs: string) => {
    const sent: number[] = [], joined: string[] = [];
    const lm: Record<string, unknown> = { ws: conn.ws, serverType: conn.type, socket: { readyState: 1 }, isSocketOpen: () => true, _lmConnIs: () => true, sendAction(a: number) { sent.push(a); } };
    const app = { hideMenu() { } };
    const $ = (s: string) => ({ val: () => (s === '#server-ws' ? typedWs : '') });
    click(lm, app, $, { connect(u: string) { joined.push(u); } }, { CLOSING: 2, CLOSED: 3 }, {}, setFree);
    return { sent, joined, lm };
  };
  const EL = 'wss://ffa.legendmod.ml:8080';
  let r = run({ ws: 'wss://live-arena-1.agar.io:443', type: 'agario' }, EL);
  check('AM-3: World Spectate on agar.io with an Expanding Land address typed joins it with the spectate pending (it did nothing)',
    r.joined.join() === EL && r.sent.length === 0 && r.lm._worldSpectatePending === true && r.lm._worldSpectatePendingUrl === EL, JSON.stringify({ j: r.joined, s: r.sent }));
  r = run({ ws: 'wss://live-arena-1.agar.io:443', type: 'agario' }, 'wss://other.example:443');
  check('AM-3: ... an address that is not Expanding Land: nothing', r.joined.length === 0 && r.sent.length === 0 && !r.lm._worldSpectatePending);
  r = run({ ws: 'wss://ffa.legendmod.ml:8081', type: 'expandingland' }, EL);
  check('AM-3: ... connected to Expanding Land: World Spectate there (opcode 55), no new connection', r.sent.join() === '55' && r.joined.length === 0 && r.lm._isWorldSpectating === true);
}

if (fail) { console.log(fail + ' check(s) FAILED'); process.exit(1); }
console.log('all spectate follow checks passed');
