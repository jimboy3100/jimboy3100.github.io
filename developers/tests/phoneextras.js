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
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = require('./lib/source-paths');
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = process.env.LM_ROOT || path.join(__dirname, '..', '..');
const mob = fs.readFileSync(path.join(root, 'LMmobile', 'LMmobile.js'), 'utf8').replace(/\r\n/g, '\n');
const main = _lmReadSource('ogario/ogario.v4.js');
let fail = 0;
const check = (n, c, info) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : '  [' + info + ']')); if (!c) fail++; };
const cutIn = (src, a, b, name) => { const i = src.indexOf(a), j = src.indexOf(b, i + a.length); if (i < 0 || j < 0) throw new Error('not found in ' + name + ': ' + a); return src.slice(i, j); };
/* a function or object-literal method: from `head` to its closing brace (braces outside comments / strings) */
const body = (src, head) => {
  const i = src.indexOf(head);
  if (i < 0) return null;
  let d = 0, k = src.indexOf('{', i + head.length - 1);
  for (; k < src.length; k++) {
    const ch = src[k], nx = src[k + 1];
    if (ch === '/' && nx === '/') { k = src.indexOf('\n', k); continue; }
    if (ch === '/' && nx === '*') { k = src.indexOf('*/', k + 2) + 1; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { for (k++; k < src.length && src[k] !== ch; k++) if (src[k] === '\\') k++; continue; }
    if (ch === '{') d++; else if (ch === '}' && !--d) break;
  }
  return src.slice(i, k + 1);
};
const store = new Map();
const ctx = { console, JSON, Math, Object, Number, isFinite, setTimeout(f) { f(); },
  localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) } };
ctx.window = ctx;
vm.createContext(ctx);

// ── prefs
vm.runInContext(cutIn(mob, "var PREF_KEY = 'lm-mobile-prefs';", '        function savePrefs', 'LMmobile.js'), ctx);
const P = () => vm.runInContext('prefs', ctx);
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
check('the joystick always ignores the first 8 px (no slider)', /if \(rawD < 8\)\s+return\b/.test(mob) && mob.indexOf("id=\"lm-dz\"") < 0);
check('Split and Feed vibrate 10 ms with the option on', (mob.match(/if \(prefs\.tapHaptic\)\s+vibrate\(10\);/g) || []).length === 2);

// ── joystick opacity
vm.runInContext(body(mob, 'function joystickLook() {'), ctx);
ctx.jO = { style: { width: '', height: '', opacity: '' } }; ctx.jI = { style: { width: '', height: '', opacity: '' } };
vm.runInContext('prefs.jsSize = 1; prefs.jsOpacity = 0.5; joystickLook()', ctx);
check('Joystick opacity 50 %: ring and knob drawn at 0.5', ctx.jO.style.opacity === '0.5' && ctx.jI.style.opacity === '0.5', ctx.jO.style.opacity);
vm.runInContext('prefs.jsOpacity = 1; joystickLook()', ctx);
check('at 100 % the stylesheet opacity, as before', ctx.jO.style.opacity === '' && ctx.jI.style.opacity === '');

// ── Free spectate button with the real spectate code
vm.runInContext(body(mob, 'function freeSpecToggle(L) {'), ctx);
const lmBlock = ['sendSpectate() {', 'sendFreeSpectate() {', '_lmSpecFree() {'].map(h => {
  const b = body(main, '\n        ' + h);
  if (!b) throw new Error('missing ' + h);
  return b.trim();
}).join(',\n');
const mkLM = (st) => {
  ctx._sent = [];
  vm.runInContext('var lmMultiboxControlledPlayer = function () { return 1; }; var _L = {' + lmBlock + ', sendAction: function (o) { _sent.push(o); } };', ctx);
  return Object.assign(vm.runInContext('_L', ctx), { play: false, isFreeSpectate: false, isSpectateEnabled: false, _isWorldSpectating: false, isLegendWorld: false, serverType: 'agario' }, st);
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
const cmds = [];
let driving = true;
ctx.LMReplayStudio = { isDriving: () => driving, command: (c, a) => { cmds.push(c + ' ' + a); return true; } };
ctx.toastr = { info() { } }; ctx.lmT = k => k;
const mkBtn = () => { const h = {}; return { h, addEventListener: (t, f) => { h[t] = f; } }; };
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

// ── held Feed and a death (LMEvents playerDied): the death of the player you control or the game
// over ends it, another player's death while you steer a living one does not
let stops = 0;
ctx.feedStop = () => { stops++; };
vm.runInContext(body(mob, 'function feedDeath('), ctx);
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

// ── held Feed and a multibox switch, with the game's real macro feed (application.macroFeed,
// window.core.act): a held E and the phone's held Feed button stay with the player they started
// on; a switch of the player you control (the real lmSetMbUnit -> application._lmFocusInputEnd)
// ends both, and nothing reaches the player switched to until pressed again (the button followed
// the focus before). Its own death / server change listeners end it too.
{
  let fnow = 0, frames = [];
  const fctx = { Math, Number, performance: { now: () => fnow }, defaultmapsettings: { macroFeeding: 10 }, spects: [] };
  fctx.window = fctx;
  fctx.requestAnimationFrame = (f) => { frames.push(f); return frames.length; };
  fctx.cancelAnimationFrame = () => { frames = []; };
  fctx.setInterval = () => 1; fctx.clearInterval = () => { };
  vm.createContext(fctx);
  const mainLf = main.replace(/\r\n/g, '\n');
  const ca = mainLf.indexOf('\n        act(m, bound) {'), cb = mainLf.indexOf('\n        specialOn() {', ca);
  const parts = ['function getActiveSpect(', 'function lmActiveUnit(', '        feed(bound) {', '        _lmFeedTick(bind, mode) {', '        macroFeed(on) {', '        _lmLifeInputEnd(', '        _lmFocusInputEnd() {'].map((h) => body(mainLf, h));
  /* the switch: the real lmSetMbUnit with the unit checks it asks (the unit here has no player slot) */
  const sw = ['function lmMbAlive(', 'function lmMbUnitValid(', 'function lmMbStatus(', 'function lmMbSlotOf(', 'function lmSetMbUnit('].map((h) => body(mainLf, h));
  const fs2 = [body(mob, 'function feedStart() {'), body(mob, 'function feedStop() {')];
  if (ca < 0 || cb < 0 || parts.concat(sw, fs2).some((p) => !p)) check('feed code found', false);
  else {
    vm.runInContext(parts[0] + '\n' + parts[1] + '\n' + sw.join('\n') + '\nvar lmMbPlayers = window.lmMbPlayers = { activeSlot: 1, focusSeq: 0, bySource: new Map(), isCurrent: function () { return false; } };\n' +
      'function lmMbFallbackUnit() { return 0; }\nwindow.LMEvents = { _has: function () { return false; } };\n' +
      'window.core = {' + mainLf.slice(ca, cb) + '\n};\nvar application = window.application = {\n' + parts.slice(2).join(',\n') + '\n};\n' +
      'var feedIv = null, feedMacroOn = false;\nfunction feedWatch() { }\nfunction emitKey() { }\n' + fs2.join('\n') + '\nwindow._lmMobileFeedHeld = function () { return feedMacroOn; };\nwindow._lmMobileFeedStop = feedStop;\n' +
      'var ogario = {};\nfunction resetonkeydown() { }\nfunction $() { return { hide: function () { } }; }', fctx);
    const swap = (u) => fctx.lmSetMbUnit(u);
    const sent = [];
    const p = (name, o) => Object.assign({ socket: { readyState: 1, OPEN: 1 }, isSocketOpen() { return true; }, sendEject() { sent.push(name); } }, o);
    fctx.legendmod = p('main', { play: true, _connectSeq: 1 });
    fctx.spects.push(p('unit', { number: 2, player: true, active: true, connectionGeneration: 1, playerCellIDs: [1] }));
    fctx.application._lmLifeStartAt = 1;
    const frame = (t) => { while (fnow < t) { fnow += 16; const f = frames; frames = []; f.forEach((cb2) => cb2(fnow)); } };
    const n = (who) => sent.filter((s) => s === who).length;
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
    /* the unit the held Feed feeds leaves (a removed or closed unit) with its number still in the
     * focus: lmActiveUnit gives the main player then; the held Feed is not moved to it, it feeds
     * nobody; the focus on a player again is a switch, which ends it */
    sent.length = 0;
    vm.runInContext('feedStart()', fctx); frame(1100);
    const gone = fctx.spects.pop();
    const m0 = n('main'), u0 = n('unit'); frame(1400);
    check('phone Feed held on a unit that leaves, its number still selected: nothing fed, P1 not in its place, still held', u0 >= 5 && n('main') === m0 && n('unit') === u0 && fctx.application.macroFeedActive, n('main') - m0);
    swap(0); frame(1700);
    check('    ... the focus on P1 again (a switch): the held Feed ends, P1 is not fed (it fed P1 before)', n('main') === m0 && !fctx._lmMobileFeedHeld() && !fctx.application.macroFeedActive, n('main') - m0);
    fctx.spects.push(gone);
    /* the end of the life of the player you control: by a death the phone's own listener ends it
     * (feedDeath above), _lmLifeInputEnd() leaves it; by a lost socket, a removal, Multibox off
     * (_lmLifeInputEnd(true)) it ends here: the player the focus goes to is not fed */
    swap(2); vm.runInContext('feedStart()', fctx); frame(1800);
    fctx.application._lmLifeInputEnd();
    check('_lmLifeInputEnd() (a death): the phone Feed is left to its own death listener', fctx._lmMobileFeedHeld() && fctx.application.macroFeedActive);
    fctx.application._lmLifeInputEnd(true); swap(0);
    const m1 = n('main'); frame(2000);
    check('_lmLifeInputEnd(true) (the unit you control lost its socket / was removed): the phone Feed ends, P1 the focus went to is not fed',
      !fctx._lmMobileFeedHeld() && !fctx.application.macroFeedActive && n('main') === m1, n('main') - m1);
  }
  /* no simulated W key loop any more: without the game's macroFeed the button starts nothing */
  if (fs2.every(Boolean)) {
    const nctx = { timers: 0, keys: 0 };
    nctx.setInterval = () => { nctx.timers++; return 1; }; nctx.clearInterval = () => { };
    nctx.document = { dispatchEvent() { nctx.keys++; } };
    vm.createContext(nctx);
    vm.runInContext('var application = {}, feedMacroOn = false;\nfunction feedWatch() { }\nfunction emitKey() { document.dispatchEvent(); }\n' + fs2.join('\n') + '\nfeedStart(); feedStop();', nctx);
    check('phone Feed without macroFeed: no 50 ms key loop, no key events', nctx.timers === 0 && nctx.keys === 0, nctx.timers + '/' + nctx.keys);
  }
}

// ── multibox switcher & selector (#79): slot label/color, adaptive 2P/3P gestures, validation, placement
{
  const mbSrc = cutIn(mob, mob.indexOf('        /* ═══════════════════════════════════════════════════════\n         *  MULTIBOX — compact adaptive switcher & direct selector') >= 0 ? '        /* ═══════════════════════════════════════════════════════\n         *  MULTIBOX — compact adaptive switcher & direct selector' : '        var bMb =', '        /* optional team ping', 'LMmobile.js');
  const evHandlers = Object.create(null);
  const winListeners = Object.create(null), vvListeners = Object.create(null);
  const mctx = {
    Math, Number, String, Boolean, Array, Object, Set, Map, RegExp, parseFloat, parseInt, isNaN, isFinite,
    console,
    navigator: { vibrate() { } },
    lmMbSlotColor: null,
    lmMbStatus: null,
    lmMbPendingUnit: null,
    lmMbUnitValid: null,
    LMEvents: {
      on(t, fn) { (evHandlers[t] = evHandlers[t] || []).push(fn); },
      off(t, fn) { if (evHandlers[t]) evHandlers[t] = evHandlers[t].filter((f) => f !== fn); },
      emit(t, d) { (evHandlers[t] || []).forEach((fn) => fn(d)); }
    },
    LMPractice: { on: false },
    application: {
      multiboxSwapped: [],
      mbSelectAdjacent(dir) { this.multiboxSwapped.push('adj:' + dir); },
      mbSelectPlayer(slot) { this.multiboxSwapped.push('slot:' + slot); },
      multiboxswap() { this.multiboxSwapped.push('swap'); },
      displayStats() { },
      mbEnable() { this.multiboxSwapped.push('enable'); }
    },
    prefs: { mbMode: 'auto', btnOpacity: 0.72, btnScale: 1, tapHaptic: false },
    T(k) { return k; },
    tById(list, id) {
      for (let i = 0; i < (list ? list.length : 0); i++) if (list[i].identifier === id) return list[i];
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
    _timers: new Map(),
    _rafs: [],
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
    addEventListener(type, fn) { (winListeners[type] = winListeners[type] || []).push(fn); },
    _fireWin(type, ev) {
      const e = Object.assign({ type }, ev || {});
      for (const fn of (winListeners[type] || [])) fn(e);
    },
    visualViewport: {
      offsetLeft: 0, offsetTop: 0, width: 844, height: 390,
      addEventListener(type, fn) { (vvListeners[type] = vvListeners[type] || []).push(fn); },
      _fire(type, ev) {
        const e = Object.assign({ type }, ev || {});
        for (const fn of (vvListeners[type] || [])) fn(e);
      }
    }
  };
  mctx.window = mctx;
  mctx.Date = { now: () => mctx._now };
  mctx.performance = { now: () => mctx._now };
  mctx.setTimeout = (fn, ms) => {
    const id = mctx._nextT++;
    mctx._timers.set(id, { fn, at: mctx._now + (ms || 0) });
    return id;
  };
  mctx.clearTimeout = (id) => { mctx._timers.delete(id); };
  mctx.requestAnimationFrame = (fn) => { mctx._rafs.push(fn); return mctx._rafs.length; };
  const tick = (ms) => {
    mctx._now += ms;
    let fired = true;
    while (fired) {
      fired = false;
      for (const [id, t] of [...mctx._timers.entries()]) {
        if (t.at <= mctx._now) { mctx._timers.delete(id); t.fn(); fired = true; }
      }
    }
    while (mctx._rafs.length) mctx._rafs.shift()();
  };
  const makeStyle = (el) => ({
    _props: Object.create(null),
    setProperty(k, v) { this._props[k] = String(v); },
    getPropertyValue(k) { return this._props[k] || ''; },
    removeProperty(k) { delete this._props[k]; },
    _left: '', _top: '', _right: '', _bottom: '', _width: '', _height: '',
    get left() { return this._left; },
    set left(v) { this._left = String(v); el._rect.left = parseFloat(v) || 0; el._rect.right = el._rect.left + el._rect.width; },
    get top() { return this._top; },
    set top(v) { this._top = String(v); el._rect.top = parseFloat(v) || 0; el._rect.bottom = el._rect.top + el._rect.height; },
    get width() { return this._width; },
    set width(v) { this._width = String(v); el._rect.width = parseFloat(v) || 0; el._rect.right = el._rect.left + el._rect.width; },
    get height() { return this._height; },
    set height(v) { this._height = String(v); el._rect.height = parseFloat(v) || 0; el._rect.bottom = el._rect.top + el._rect.height; }
  });
  const makeClassList = () => {
    const s = new Set();
    return {
      add(...cs) { cs.forEach((c) => c && s.add(c)); },
      remove(...cs) { cs.forEach((c) => s.delete(c)); },
      toggle(c, force) { if (force === undefined ? !s.has(c) : !!force) s.add(c); else s.delete(c); },
      contains(c) { return s.has(c); }
    };
  };
  const makeEl = (tag, rect) => {
    const el = {
      tagName: String(tag || 'div').toUpperCase(),
      id: '',
      className: '',
      textContent: '',
      hidden: false,
      disabled: false,
      children: [],
      parentNode: null,
      dataset: {},
      attributes: Object.create(null),
      classList: makeClassList(),
      _listeners: Object.create(null),
      _rect: Object.assign({ left: 0, top: 0, right: 48, bottom: 48, width: 48, height: 48 }, rect || {}),
      setAttribute(k, v) { this.attributes[k] = String(v); },
      getAttribute(k) { return this.attributes[k]; },
      removeAttribute(k) { delete this.attributes[k]; },
      appendChild(c) {
        if (c.parentNode && Array.isArray(c.parentNode.children)) {
          const idx = c.parentNode.children.indexOf(c);
          if (idx >= 0) c.parentNode.children.splice(idx, 1);
        }
        c.parentNode = el; el.children.push(c); return c;
      },
      contains(target) { return el === target || el.children.some((c) => c.contains(target)); },
      addEventListener(type, fn) { (el._listeners[type] = el._listeners[type] || []).push(fn); },
      removeEventListener(type, fn) {
        if (!el._listeners[type]) return;
        el._listeners[type] = el._listeners[type].filter((f) => f !== fn);
      },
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
  const fire = (el, type, ev) => {
    const e = Object.assign({ type, target: el, detail: 1, preventDefault() { }, stopPropagation() { } }, ev || {});
    const list = el._listeners[type] || [];
    for (const fn of list) fn.call(el, e);
    return e;
  };
  const docListeners = Object.create(null);
  mctx.document = {
    body: makeEl('body'),
    documentElement: makeEl('html'),
    createElement: (tag) => makeEl(tag),
    getElementById() { return null; },
    addEventListener(type, fn) { (docListeners[type] = docListeners[type] || []).push(fn); },
    removeEventListener(type, fn) {
      if (docListeners[type]) docListeners[type] = docListeners[type].filter((f) => f !== fn);
    },
    _fire(type, ev) {
      const e = Object.assign({ type, preventDefault() { }, stopPropagation() { } }, ev || {});
      for (const fn of (docListeners[type] || [])) fn(e);
    }
  };
  mctx.sp.classList = makeClassList();
  mctx.mk = (tag) => makeEl(tag);
  mctx.drawer = makeEl('div');
  mctx.drawerInsert = (el) => mctx.drawer.appendChild(el);
  mctx.getComputedStyle = (el) => Object.assign({ getPropertyValue() { return '0px'; } }, (el && el._computedStyle) || {});
  mctx.bEd = makeEl('button', { left: 780, top: 8, width: 32, height: 32, right: 812, bottom: 40 });
  mctx.joyZone = { l: 20, t: 200, r: 160, b: 340 };
  mctx.bFeed = makeEl('button', { left: 740, top: 320, width: 64, height: 64, right: 804, bottom: 384 });
  mctx.bSplit = makeEl('button', { left: 660, top: 320, width: 64, height: 64, right: 724, bottom: 384 });
  mctx.bDbl = makeEl('button', { left: 660, top: 260, width: 44, height: 44, right: 704, bottom: 304 });
  mctx.b16 = makeEl('button', { left: 716, top: 260, width: 44, height: 44, right: 760, bottom: 304 });
  mctx.bCfg = makeEl('div', { left: 60, top: 340, width: 40, height: 40, right: 100, bottom: 380 });
  mctx._manageBtn = null;

  const mbc = { defaultSettings: null };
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
  vm.runInContext(mbSrc + '\nbuildMbButton(); this._mb = { bMb: () => bMb, bMbManage: () => bMbManage, mbFace: () => mbFace, mbPanel: () => mbPanel, syncMbIndicator, syncMbManageBtn, mbPlaceTrigger, mbPlayerNo, mbAttachedCount, mbCancel, mbElVisible, mbTriggerVisible, mbManageAction, mbGameplayContext, mbOpenSelector, mbSession, mbOverlaps, mbPickerGeometryValid };', mctx);

  const bMb = mctx._mb.bMb();
  mctx._manageBtn = mctx._mb.bMbManage();
  const face = mctx._mb.mbFace();
  const isClosed = () => { const p = mctx._mb.mbPanel(); return !p || p.hidden === true; };
  const makeSlot = (slot, opts) => Object.assign({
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
  const setReg = (slots, activeSlot, pending) => {
    const bySlot = new Map();
    const bySource = new Map();
    const hasUnit = slots.some(([s, p]) => s > 1 && p && p.player === true && !p._lmRemoved);
    for (const [s, p] of slots) {
      bySlot.set(s, p);
      if (s === 1 && p) p.multiBoxPlayerExists = hasUnit;
      if (s > 1 && p && p.number) bySource.set(p.number, p);
    }
    const p1 = bySlot.get(1);
    mctx.connection = p1 || null;
    mctx.spects = [...bySlot.entries()].filter(([s]) => s > 1).map(([, p]) => p);
    mctx.multiboxPlayerEnabled = activeSlot > 1 && bySlot.get(activeSlot) ? bySlot.get(activeSlot).number : null;
    mctx.legendmod = p1 || { multiBoxPlayerExists: hasUnit };
    mctx.lmMbPlayers = {
      activeSlot,
      bySource,
      get(s) { return bySlot.get(s) || null; },
      entries() { return [...bySlot.entries()]; },
      pending() { return pending || null; }
    };
    mctx._mb.syncMbIndicator();
    mctx._mb.syncMbManageBtn();
  };

  // Authoritative slot label, color & attached-only count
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

  // Reserved-only connecting slot does not count as attached player; P1 trigger stays visible while drawer manage hides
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

  // Connecting is not pending focus; the primary face remains authoritative.
  const connectingP2 = makeSlot(2, { pending: true, alive: false });
  setReg([[1, u1], [2, connectingP2]], 1);
  check('attached connecting P2 without pending focus has independent connecting cue',
    bMb.dataset.connecting === '2' && bMb.dataset.pending === '' && face.textContent === 'P1' &&
    bMb.getAttribute('aria-label').includes('game1.hud.mbConnecting'));
  setReg([[1, u1], [2, u2]], 1);
  check('connection cue clears when P2 becomes alive', bMb.dataset.connecting === '' && face.textContent === 'P1');
  setReg([[1, u1], [2, connectingP2]], 1);
  setReg([[1, u1]], 1);
  check('connection cue clears when connecting P2 is removed', bMb.dataset.connecting === '' && bMb.dataset.pending === '');

  // Legacy fallback when lmMbPlayers absent
  mctx.lmMbPlayers = null;
  mctx.spects = [{ number: 1, player: false }, { number: 2, player: true }, { number: 3, player: false }, { number: 5, player: true }];
  mctx.multiboxPlayerEnabled = 5;
  mctx.legendmod = { multiBoxPlayerExists: true };
  mctx._mb.syncMbIndicator();
  check('legacy fallback: second living unit with Full Map spectator is P3', mctx._mb.mbPlayerNo() === 3 && face.textContent === 'P3');

  // Single-player default visibility & M25 legacy hold-mode first-activation; Practice & Replay gating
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

  // 2P instant touchstart switch without 250ms throttle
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

  // 3P adaptive: short tap swaps on release; >10px move cancels; 300ms hold opens picker; hold+release leaves open for second tap
  const bPt = (dx, dy) => { const r = bMb.getBoundingClientRect(); return { clientX: r.left + 20 + (dx || 0), clientY: r.top + 20 + (dy || 0) }; };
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

  // 3P hold opens picker, hold+release stays open, chip tap touchstart->touchend selects P3 directly
  mctx.application.multiboxSwapped = [];
  fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 22 }, bPt())] });
  // Change mbMode mid-press: mode-freeze must finish current press under started rules
  mctx.prefs.mbMode = 'instant';
  // Unrelated finger must be ignored
  fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 99 }, bPt())] });
  tick(305);
  const panel = mctx._mb.mbPanel();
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

  // Reopen & pick valid P3 chip via second tap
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

  // One-gesture hold -> drag onto chip -> release selects P2 directly
  mctx.application.multiboxSwapped = [];
  fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 27 }, bPt())] });
  tick(305);
  const r2 = panel.children[1].getBoundingClientRect();
  fire(bMb, 'touchmove', { changedTouches: [{ identifier: 27, clientX: r2.left + 4, clientY: r2.top + 4 }] });
  fire(bMb, 'touchend', { changedTouches: [{ identifier: 27, clientX: r2.left + 4, clientY: r2.top + 4 }] });
  check('hold-drag-release selects P2 chip directly and closes picker',
    mctx.application.multiboxSwapped.length === 1 && mctx.application.multiboxSwapped[0] === 'slot:2' && isClosed());

  // Hold -> drag >10px off button onto empty space -> release closes picker without swapping
  mctx.application.multiboxSwapped = [];
  fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 28 }, bPt())] });
  tick(305);
  fire(bMb, 'touchend', { changedTouches: [{ identifier: 28, clientX: 5, clientY: 5 }] });
  check('hold-drag-off-to-empty-space closes picker without swapping',
    mctx.application.multiboxSwapped.length === 0 && isClosed());

  // Keyboard accessibility (click with detail === 0)
  mctx.application.multiboxSwapped = [];
  fire(bMb, 'click', { detail: 0 });
  check('keyboard click (detail=0) cycles multibox slot', mctx.application.multiboxSwapped.length === 1 && mctx.application.multiboxSwapped[0] === 'adj:1');

  // #79 lifecycle event forwarding: e.active reaches mbOnLifecycle(e)
  mctx.mbStopT = 77;
  mctx._mbStopClearCalls = 0;
  mctx.LMEvents.emit('playerSpawned', { active: false });
  const inactiveKept = mctx.mbStopT === 77 && mctx._mbStopClearCalls === 0;
  mctx.LMEvents.emit('playerSpawned', { active: true });
  check('#79 lifecycle forwarding: active playerSpawned cancels mbStopT while inactive does not',
    inactiveKept && mctx.mbStopT === null && mctx._mbStopClearCalls === 1,
    inactiveKept + '/' + mctx.mbStopT + '/' + mctx._mbStopClearCalls);

  // #79 utility-row drawer fallback when floating space is blocked, and return when space opens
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

  // #79 #lm-stats + mbManageAction stay synchronized on DOM display state
  {
    const mStatsEl = makeEl('div');
    const origStats = makeEl('div');
    const spEl = { classList: makeClassList() };
    const stH = cutIn(mob, "            mStats.addEventListener('touchstart', function (e) {", '            /* position #lm-stats', 'LMmobile.js');
    const mgH = body(mob, '        function mbManageAction() {');
    const sctx = {
      mStats: mStatsEl,
      sp: spEl,
      rootL: { style: { opacity: '' } },
      leftOpacity: () => '0.55',
      setSettingsOpen(open) { spEl.classList.toggle('on', !!open); sctx.rootL.style.opacity = sctx.leftOpacity(); },
      prefs: { mbMode: 'auto' },
      mbAttachedCount: () => 2,
      mbGameplayContext: () => true,
      mbCancel() { },
      syncMbIndicator() { },
      defaultmapsettings: { showStats: true },
      application: { displayStats() { } },
      document: { getElementById: (id) => (id === 'stats-hud' ? origStats : null) }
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

  // MB-M16 / MB-M17: settings/editor visibility gating, mid-hold roster invalidation, throttled hold,
  // 3->2->1 obstacle avoidance & abort, geometry invalidation, and mbLayoutSig swap stability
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
    const prevParent = bMb.parentNode;
    slotWrap.appendChild(bMb);
    fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 42 }, bPt())] });
    fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 42 }, bPt())] });
    check('MB-M16: hidden .lm-ed-slot parent blocks switcher interaction', mctx.application.multiboxSwapped.length === 0 && isClosed());
    prevParent.appendChild(bMb);

    // Mid-hold slotEpoch bump invalidates hold timer before opening selector
    fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 43 }, bPt())] });
    u2.slotEpoch = 9;
    tick(310);
    fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 43 }, bPt())] });
    check('MB-M16: roster change mid-hold aborts hold timer cleanly without swapping or opening',
      mctx.application.multiboxSwapped.length === 0 && isClosed());
    u2.slotEpoch = 1;

    // Throttled timer on release >= 300ms opens picker instead of unintended swap
    fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 44 }, bPt())] });
    mctx._timers.clear();
    mctx._now += 320;
    fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 44 }, bPt())] });
    check('MB-M16: throttled hold release (>=300ms) opens selector instead of cycling', !isClosed() && mctx.application.multiboxSwapped.length === 0);
    fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 45 }, bPt())] });
    fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 45 }, bPt())] });

    // 3->2->1 obstacle fallback & tiny viewport abort
    const panel = mctx._mb.mbPanel();
    const mmEl = makeEl('div', { left: 600, top: 0, right: 844, bottom: 295, width: 244, height: 295 });
    const origGetById = mctx.document.getElementById;
    mctx.document.getElementById = (id) => (id === 'minimap-hud' ? mmEl : origGetById(id));
    mctx._mb.mbPlaceTrigger();
    fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 46 }, bPt())] });
    tick(310);
    fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 46 }, bPt())] });
    const colsUsed = panel.style.gridTemplateColumns;
    const p2Chip = panel.children[1];
    // Shifting trigger geometry while panel is open rejects chip tap
    bMb._rect.left += 30; bMb._rect.right += 30;
    const r2Bad = p2Chip.getBoundingClientRect();
    fire(p2Chip, 'touchstart', { changedTouches: [{ identifier: 47, clientX: r2Bad.left + 4, clientY: r2Bad.top + 4 }] });
    fire(p2Chip, 'touchend', { changedTouches: [{ identifier: 47, clientX: r2Bad.left + 4, clientY: r2Bad.top + 4 }] });
    check('MB-M17: geometry shift invalidates open selector tap cleanly', mctx.application.multiboxSwapped.length === 0 && isClosed());
    bMb._rect.left -= 30; bMb._rect.right -= 30;

    // C11: Individual chip layout shift cancels hold-drag commit even when trigger rect did not move
    mctx.application.multiboxSwapped = [];
    fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 471 }, bPt())] });
    tick(310);
    const oldChipRect = panel.children[1].getBoundingClientRect();
    const prevPanelLeft = panel.style.left;
    panel.style.left = (parseFloat(panel.style.left || '0') + 60) + 'px';
    fire(bMb, 'touchend', { changedTouches: [{ identifier: 471, clientX: oldChipRect.left + 4, clientY: oldChipRect.top + 4 }] });
    check('C11: chip layout shift after opening cancels hold-drag selection', mctx.application.multiboxSwapped.length === 0 && isClosed());
    panel.style.left = prevPanelLeft;

    // C11: Short physical input tap (90ms via e.timeStamp) dispatched late (350ms wall clock) still cycles
    mctx.application.multiboxSwapped = [];
    fire(bMb, 'touchstart', { timeStamp: mctx._now, changedTouches: [Object.assign({ identifier: 472 }, bPt())] });
    const tapEventEnd = mctx._now + 90;
    mctx._now += 350;
    fire(bMb, 'touchend', { timeStamp: tapEventEnd, changedTouches: [Object.assign({ identifier: 472 }, bPt())] });
    check('C11: short physical tap (e.timeStamp delta <300ms) remains a tap despite dispatch delay',
      mctx.application.multiboxSwapped.join() === 'adj:1' && isClosed());

    // C11: Long physical hold (e.timeStamp delta >=300ms) never short-tap cycles
    mctx.application.multiboxSwapped = [];
    fire(bMb, 'touchstart', { timeStamp: mctx._now, changedTouches: [Object.assign({ identifier: 473 }, bPt())] });
    mctx._now += 350;
    fire(bMb, 'touchend', { timeStamp: mctx._now, changedTouches: [Object.assign({ identifier: 473 }, bPt())] });
    check('C11: delayed hold (>300ms e.timeStamp) never triggers unintended short-tap swap',
      mctx.application.multiboxSwapped.length === 0);
    mctx._mb.mbCancel();

    // C11: Roster replacement emitted via playerRemoved cancels adaptive pending tap
    mctx.application.multiboxSwapped = [];
    fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 474 }, bPt())] });
    const prevU3Epoch = u3.slotEpoch;
    u3.slotEpoch++;
    mctx.LMEvents.emit('playerRemoved', { active: false });
    fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 474 }, bPt())] });
    check('C11: adaptive gesture cancelled on roster replacement via playerRemoved', mctx.application.multiboxSwapped.length === 0 && isClosed());
    u3.slotEpoch = prevU3Epoch;

    // C11: Legacy registry-less short tap still cycles via fallback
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

    // Tiny viewport aborts opening instead of clipping offscreen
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

    // Editor visibility lock: mbPlaceTrigger does not force bMb visible during active editor session
    mctx.document.body.classList.add('lm-ed-on');
    bMb.style.visibility = 'hidden';
    mctx._mb.mbPlaceTrigger();
    const keptHiddenInEditor = bMb.style.visibility === 'hidden';
    mctx.document.body.classList.remove('lm-ed-on');
    mctx._mb.mbPlaceTrigger();
    check('0e5b88252/MB-M17: mbPlaceTrigger leaves bMb visibility untouched while editor is open', keptHiddenInEditor);

    // #79 picker combat-safe 3->2->1 layout matrix, ph=+14 height, decorative HUD pass-1 relaxation & joystick avoidance
    {
      const panel = mctx._mb.mbPanel();
      const origGetById = mctx.document.getElementById;
      const savedJoy = mctx.joyZone;
      const savedW = mctx.innerWidth, savedH = mctx.innerHeight;
      const savedVvW = mctx.visualViewport.width, savedVvH = mctx.visualViewport.height;
      const savedFeed = Object.assign({}, mctx.bFeed._rect);
      const savedSplit = Object.assign({}, mctx.bSplit._rect);
      const savedDbl = Object.assign({}, mctx.bDbl._rect);
      const saved16 = Object.assign({}, mctx.b16._rect);
      const setBox = (el, l, t, w, h) => { el._rect = { left: l, top: t, right: l + w, bottom: t + h, width: w, height: h }; };
      const placeBMb = (l, t) => {
        bMb.style.left = l + 'px'; bMb.style.top = t + 'px';
        bMb._rect = { left: l, top: t, right: l + 48, bottom: t + 48, width: 48, height: 48 };
      };
      const overlapsCombat = (pr) => [mctx.bSplit, mctx.bFeed, mctx.bDbl, mctx.b16].some((el) =>
        mctx._mb.mbOverlaps(pr, el.getBoundingClientRect(), 4)) ||
        (mctx.joyZone && mctx._mb.mbOverlaps(pr, { left: mctx.joyZone.l, top: mctx.joyZone.t, right: mctx.joyZone.r, bottom: mctx.joyZone.b }, 4));

      // ph height estimate uses +14 (2 rows = 2*44 + 8 + 14 = 110; viewport 120px high has inner height 108px -> aborts!)
      setReg([[1, u1], [2, u2], [3, u3], [4, u4]], 1);
      mctx.innerWidth = 400; mctx.innerHeight = 120;
      mctx.visualViewport.width = 400; mctx.visualViewport.height = 120;
      setBox(mctx.bFeed, 340, 60, 48, 48); setBox(mctx.bSplit, 280, 60, 48, 48);
      setBox(mctx.bDbl, 280, 10, 40, 40); setBox(mctx.b16, 340, 10, 40, 40);
      mctx.joyZone = { l: 0, t: 0, r: 40, b: 120 };
      placeBMb(180, 62);
      // 4 chips with 3-col (rows=2 -> ph=110 > 108), 2-col (ph=110 > 108), 1-col (ph=214 > 108) must NOT fit inside 108px
      const abortedPh14 = !mctx._mb.mbOpenSelector(mctx._mb.mbSession()) && isClosed();
      mctx._mb.mbCancel();

      // 3->2->1 combat-safe matrix on 844x390 with 3 players
      setReg([[1, u1], [2, u2], [3, u3]], 1);
      mctx.innerWidth = savedW; mctx.innerHeight = savedH;
      mctx.visualViewport.width = savedVvW; mctx.visualViewport.height = savedVvH;
      // Corridor 120px wide (500..620) around anchor (536, 330): 3-col (162) overlaps joyZone/bSplit, 2-col (110) fits!
      // Block below/sides with bDbl/b16/bFeed so only above/left/right in corridor is tested
      mctx.joyZone = { l: 0, t: 0, r: 498, b: 390 };
      setBox(mctx.bSplit, 622, 100, 60, 280);
      setBox(mctx.bFeed, 690, 100, 60, 280);
      setBox(mctx.bDbl, 622, 10, 44, 44);
      setBox(mctx.b16, 680, 10, 44, 44);
      placeBMb(536, 330);
      const open2 = mctx._mb.mbOpenSelector(mctx._mb.mbSession());
      const cols2 = panel.style.gridTemplateColumns, rect2 = panel.getBoundingClientRect();
      mctx._mb.mbCancel();

      // Narrow corridor 70px wide (500..570): 3-col (162) and 2-col (110) blocked by joyZone + bSplit, 1-col (58x162) fits!
      setBox(mctx.bSplit, 570, 100, 60, 280);
      placeBMb(508, 330);
      const open1 = mctx._mb.mbOpenSelector(mctx._mb.mbSession());
      const cols1 = panel.style.gridTemplateColumns, rect1 = panel.getBoundingClientRect();
      mctx._mb.mbCancel();

      // Decorative HUD blocks pass 0; pass 1 relaxes decorative HUD while STILL avoiding combat controls & joyZone
      const lbHud = makeEl('div', { left: 480, top: 0, right: 844, bottom: 390, width: 364, height: 390 });
      mctx.document.getElementById = (id) => (id === 'leaderboard-hud' ? lbHud : origGetById(id));
      const openPass1Hud = mctx._mb.mbOpenSelector(mctx._mb.mbSession());
      const colsPass1 = panel.style.gridTemplateColumns, rectPass1 = panel.getBoundingClientRect();
      // Tapping chip while stationary pass-1 decorative HUD overlaps must still succeed
      const p3c = panel.children[2].getBoundingClientRect();
      mctx.application.multiboxSwapped = [];
      fire(panel.children[2], 'touchstart', { changedTouches: [{ identifier: 511, clientX: p3c.left + 4, clientY: p3c.top + 4 }] });
      fire(panel.children[2], 'touchend', { changedTouches: [{ identifier: 511, clientX: p3c.left + 4, clientY: p3c.top + 4 }] });
      const pass1CommitOk = mctx.application.multiboxSwapped.join() === 'slot:3' && isClosed();

      // Combat-control + macro button + joystick total block: pass 1 MUST abort rather than overlap combat controls or joyZone
      const q1Btn = makeEl('button', { left: 502, top: 100, width: 64, height: 220, right: 566, bottom: 320 });
      mctx._extraControls = { q1: q1Btn };
      const abortedCombatBlock = !mctx._mb.mbOpenSelector(mctx._mb.mbSession()) && isClosed();
      mctx._extraControls = null;
      mctx.document.getElementById = origGetById;

      // Held joystick avoidance when joyZone is null & fixedJoystick is false
      mctx.joyZone = null;
      mctx.jId = 7; mctx.org = { x: 536, y: 200 }; mctx.JR = 55;
      setBox(mctx.bSplit, 570, 100, 60, 280);
      setBox(mctx.bFeed, 430, 100, 60, 280);
      const abortedHeldJoy = !mctx._mb.mbOpenSelector(mctx._mb.mbSession()) && isClosed();
      mctx.jId = null;

      // mbPickerGeometryValid rejects viewport shrinkage and moved combat/HUD obstacles
      mctx.joyZone = { l: 20, t: 200, r: 160, b: 340 };
      mctx.bFeed._rect = savedFeed; mctx.bSplit._rect = savedSplit; mctx.bDbl._rect = savedDbl; mctx.b16._rect = saved16;
      mctx._mb.mbPlaceTrigger();
      mctx._mb.mbOpenSelector(mctx._mb.mbSession());
      const openPr = panel.getBoundingClientRect();
      mctx.innerWidth = Math.floor(openPr.right) - 20;
      mctx.visualViewport.width = mctx.innerWidth;
      const invalidOnVpShrink = !mctx._mb.mbPickerGeometryValid();
      mctx.innerWidth = savedW; mctx.visualViewport.width = savedVvW;
      // Move bSplit onto open picker -> invalid!
      mctx.bSplit._rect = { left: openPr.left + 4, top: openPr.top + 4, right: openPr.left + 68, bottom: openPr.top + 68, width: 64, height: 64 };
      const invalidOnMovedCombat = !mctx._mb.mbPickerGeometryValid();
      mctx.bSplit._rect = savedSplit;
      // Move minimap-hud onto open picker (opened via pass 0) -> invalid!
      const movedMm = makeEl('div', { left: openPr.left, top: openPr.top, right: openPr.left + 80, bottom: openPr.top + 80, width: 80, height: 80 });
      mctx.document.getElementById = (id) => (id === 'minimap-hud' ? movedMm : origGetById(id));
      const invalidOnMovedHud = !mctx._mb.mbPickerGeometryValid();
      mctx.document.getElementById = origGetById;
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

    // #79 visualViewport / window resize mbCancel() (real handlers from LMmobile.js)
    {
      const winResizeSrc = cutIn(mob, "        window.addEventListener('resize', function () {", "        canvas.addEventListener('touchstart'", 'LMmobile.js');
      const vvSrc = cutIn(mob, "        if ('visualViewport' in window && window.visualViewport) {", '        /* ═══', 'LMmobile.js');
      vm.runInContext('var asp = 1, jId = null, pOn = false; function jHide() {} function debouncedReposition() {}\n' +
        winResizeSrc + '\n' + vvSrc, mctx);
      setReg([[1, u1], [2, u2], [3, u3]], 1);
      mctx._mb.mbPlaceTrigger();
      // 1. window resize cancels pending hold
      mctx.application.multiboxSwapped = [];
      fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 601 }, bPt())] });
      mctx._fireWin('resize');
      tick(350);
      fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 601 }, bPt())] });
      const winCancelHold = mctx.application.multiboxSwapped.length === 0 && isClosed();
      // 2. window resize cancels open picker
      fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 602 }, bPt())] });
      tick(310);
      const openBeforeWin = !isClosed();
      mctx._fireWin('resize');
      const winCancelOpen = openBeforeWin && isClosed();
      // 3. visualViewport resize & scroll cancel real open picker & real pending hold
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

    // #79 gear button (bCfg) cancels active hold; mbManageAction works in main menu while still gated elsewhere
    {
      const setSettingsSrc = body(mob, '        function setSettingsOpen(');
      const gearSrc = body(mob, "bCfg.addEventListener('touchstart', function (e) {") + ');';
      vm.runInContext('var syncMbManageBtn = _mb.syncMbManageBtn, mbCancel = _mb.mbCancel; function leftOpacity() { return "0.55"; } function positionSettingsPanel() {}\n' + setSettingsSrc + '\n' + gearSrc, mctx);
      setReg([[1, u1], [2, u2], [3, u3]], 1);
      mctx.application.multiboxSwapped = [];
      mctx.sp.classList.remove('on');
      fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 610 }, bPt())] });
      fire(mctx.bCfg, 'touchstart', { changedTouches: [{ identifier: 611, clientX: 70, clientY: 350 }] });
      tick(350);
      fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 610 }, bPt())] });
      const gearCancelledHold = mctx.sp.classList.contains('on') && isClosed() && mctx.application.multiboxSwapped.length === 0;
      mctx.sp.classList.remove('on');

      // Relocated drawer manage button activates in gameplay (including hidden-trigger fallback) and rejects menu/settings/editor/practice/replay
      setReg([[1, u1]], 1);
      mctx.application.multiboxSwapped = [];
      bMb.style.display = 'none';
      mctx._mb.syncMbManageBtn();
      fire(mctx._manageBtn, 'click', {});
      const gameplayFallbackWorks = !mctx._manageBtn.hidden && mctx.application.multiboxSwapped.join() === 'enable';
      bMb.style.display = '';
      mctx._mb.syncMbManageBtn();

      const refused = [];
      mctx.application.multiboxSwapped = [];
      mctx._menu = true; fire(mctx._manageBtn, 'click', {}); refused.push(mctx.application.multiboxSwapped.length === 0); mctx._menu = false;
      mctx.sp.classList.add('on'); mctx._mb.mbManageAction(); refused.push(mctx.application.multiboxSwapped.length === 0); mctx.sp.classList.remove('on');
      mctx.document.hidden = true; mctx._mb.mbManageAction(); refused.push(mctx.application.multiboxSwapped.length === 0); mctx.document.hidden = false;
      mctx.document.body.classList.add('lm-ed-on'); mctx._mb.mbManageAction(); refused.push(mctx.application.multiboxSwapped.length === 0); mctx.document.body.classList.remove('lm-ed-on');
      mctx.LMPractice.on = true; mctx._mb.mbManageAction(); refused.push(mctx.application.multiboxSwapped.length === 0); mctx.LMPractice.on = false;
      mctx._replay = true; mctx._mb.mbManageAction(); refused.push(mctx.application.multiboxSwapped.length === 0); mctx._replay = false;
      check('#79/#111 gear button cancels active hold; relocated #lm-mb-manage works in gameplay fallback while refusing menu/settings/hidden/editor/practice/replay',
        gearCancelledHold && gameplayFallbackWorks && refused.every(Boolean),
        JSON.stringify({ gearCancelledHold, gameplayFallbackWorks, refused }));
    }

    // #79 layout signature stability on P1<->P2 swap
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

    // #79/#111 default-visible roster shrinkage abort
    {
      mctx.prefs.mbMode = 'hold';
      setReg([[1, u1], [2, u2]], 1);
      mctx.application.multiboxSwapped = [];
      fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 620 }, bPt())] });
      // Shrink from 2 -> 1 mid-hold
      setReg([[1, u1]], 1);
      mctx.LMEvents.emit('playerRemoved', { active: false });
      tick(350);
      fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 620 }, bPt())] });
      const shrinkHoldAborted = !bMb.hidden && isClosed() && mctx.application.multiboxSwapped.length === 0;

      // Shrink from 3 -> 2 while picker is open
      setReg([[1, u1], [2, u2], [3, u3]], 1);
      fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 621 }, bPt())] });
      tick(310);
      const opened3 = !isClosed();
      setReg([[1, u1], [2, u2]], 1);
      mctx.LMEvents.emit('playerRemoved', { active: false });
      const shrinkOpenAborted = opened3 && isClosed();
      fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 621 }, bPt())] });

      // 1 player hold does not open picker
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

    // #79 same-occupant _lmLife change preserves short-tap cycle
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

    // #79 mbElVisible opacity:0 / pointerEvents:none, simultaneous chip touchend, ArrowDown/ArrowUp chip focus
    {
      const elVis = makeEl('button');
      const v0 = mctx._mb.mbElVisible(elVis);
      elVis.style.opacity = '0'; const vOp0 = mctx._mb.mbElVisible(elVis); elVis.style.opacity = '';
      elVis.style.pointerEvents = 'none'; const vPeNone = mctx._mb.mbElVisible(elVis); elVis.style.pointerEvents = '';
      elVis._computedStyle = { opacity: '0' }; const vCsOp0 = mctx._mb.mbElVisible(elVis);
      elVis._computedStyle = { pointerEvents: 'none' }; const vCsPeNone = mctx._mb.mbElVisible(elVis);
      elVis._computedStyle = null;
      // .lm-ed-slot wrapper has CSS pointer-events:none, mbTriggerVisible must remain true; opacity:0 hides it
      const edSlot = makeEl('div'); edSlot.className = 'lm-ed-slot'; edSlot.classList.add('lm-ed-slot');
      edSlot._computedStyle = { pointerEvents: 'none' };
      const prevParent = bMb.parentNode;
      edSlot.appendChild(bMb);
      const slotTriggerOk = mctx._mb.mbTriggerVisible();
      edSlot.style.opacity = '0';
      const slotOp0Hidden = !mctx._mb.mbTriggerVisible();
      edSlot.style.opacity = '';
      prevParent.appendChild(bMb);

      // Simultaneous lift of tracked chip finger + unrelated finger still selects
      setReg([[1, u1], [2, u2], [3, u3]], 1);
      mctx.application.multiboxSwapped = [];
      fire(bMb, 'touchstart', { changedTouches: [Object.assign({ identifier: 640 }, bPt())] });
      tick(310);
      fire(bMb, 'touchend', { changedTouches: [Object.assign({ identifier: 640 }, bPt())] });
      const panel = mctx._mb.mbPanel();
      const r3 = panel.children[2].getBoundingClientRect();
      fire(panel.children[2], 'touchstart', { changedTouches: [{ identifier: 641, clientX: r3.left + 4, clientY: r3.top + 4 }] });
      fire(panel.children[2], 'touchend', { changedTouches: [{ identifier: 999, clientX: 5, clientY: 5 }, { identifier: 641, clientX: r3.left + 4, clientY: r3.top + 4 }] });
      const simChipOk = mctx.application.multiboxSwapped.join() === 'slot:3' && isClosed();

      // ArrowDown and ArrowUp on closed picker open and focus first visible chip
      mctx._focusedEl = null;
      fire(bMb, 'keydown', { key: 'ArrowDown' });
      const arrowDownFocused = !isClosed() && mctx._focusedEl === panel.children[0];
      mctx._mb.mbCancel();
      mctx._focusedEl = null;
      fire(bMb, 'keydown', { key: 'ArrowUp' });
      const arrowUpFocused = !isClosed() && mctx._focusedEl === panel.children[0];
      mctx._mb.mbCancel();

      check('#79 mbElVisible opacity/pointerEvents, simultaneous chip touchend & ArrowDown/ArrowUp chip focus',
        v0 && !vOp0 && !vPeNone && !vCsOp0 && !vCsPeNone && slotTriggerOk && slotOp0Hidden && simChipOk && arrowDownFocused && arrowUpFocused,
        JSON.stringify({ v0, vOp0, vPeNone, vCsOp0, vCsPeNone, slotTriggerOk, slotOp0Hidden, simChipOk, arrowDownFocused, arrowUpFocused }));
    }
  }
}

// ── decision 8: the phone buttons while the main player (P1) is dead or spectating. The real Split,
// 2x, 16x and Feed touch handlers of LMmobile.js on the real actions (developers/tests/lib/mbaction.js):
// a living multibox unit you selected gets from each button exactly what P1 gets while it plays; a
// selected unit that is dead or on a closed socket gets nothing (nor P1); the open menu blocks them
// as before. A tap on the game while P1 spectates is no follow pick then (it moved the unit's aim).
{
  const { world } = require('./lib/mbaction.js');
  const W = world();
  const h = (name) => { const b = body(mob, name + ".addEventListener('touchstart', function (e) {"); return b ? b + ');' : null; };
  const parts = [h('bSplit'), h('bDbl'), h('b16'), h('bFeed'), body(mob, "bFeed.addEventListener('touchend', function (e) {"),
    cutIn(mob, '        var lastActionByKey = {};', '        /* ═══', 'LMmobile.js'), body(mob, 'function feedStart() {'), body(mob, 'function feedStop() {')];
  if (W.missing || parts.some((p) => !p)) check('phone button / action code found', false);
  else {
    const c = W.ctx, btn = (n) => ({ n, h: {}, addEventListener(t, f) { this.h[t] = f; } });
    Object.assign(c, { bSplit: btn('split'), bDbl: btn('dbl'), b16: btn('16'), bFeed: btn('feed'), prefs: { tapHaptic: false }, vibrate() { } });
    let clock = 0;
    c.Date = { now: () => (clock += 1000) }; /* each tap past the buttons' debounce */
    vm.runInContext('var feedMacroOn = false;\nfunction feedWatch() { }\nfunction isMenuVisible() { return !!window._menu; }\n' + parts.slice(5).join('\n') +
      '\nwindow._lmMobileFeedHeld = function () { return feedMacroOn; };\n' + parts.slice(0, 4).join('\n') + '\n' + parts[4] + ');', c);
    const ev = { preventDefault() { }, stopPropagation() { }, targetTouches: [] };
    const tap = (b) => { c[b].h.touchstart(ev); if (b === 'bFeed') { W.advance(100); c.bFeed.h.touchend(ev); } W.advance(2000); };
    for (const b of ['bSplit', 'bDbl', 'b16', 'bFeed']) {
      W.state({ main: 'alive', focus: 0 }); tap(b); const ref = W.kinds('main');
      const got = ['dead', 'spectating'].map((m) => { W.state({ main: m, focus: 2 }); tap(b); return W.kinds('u2') === ref && W.count('main') === 0; });
      const none = ['dead', 'stale'].map((u) => { W.state({ main: 'dead', unit: u, focus: 2 }); tap(b); return W.log.length === 0; });
      check('phone ' + c[b].n + ' button, P1 dead / spectating, living P2 selected: P2 gets what P1 gets; P2 dead / closed socket: nothing',
        ref.length > 0 && got.every(Boolean) && none.every(Boolean), ref);
    }
    W.state({ main: 'dead', focus: 2 }); c._menu = true; tap('bSplit'); tap('bFeed');
    check('phone buttons with the menu open: nothing, also for a living P2', W.log.length === 0);
    const canvas = { tagName: 'CANVAS', closest: () => null };
    W.state({ main: 'spectating', focus: 2 }); let picked = 0; W.lm()._lmSpecCellPick = () => { picked++; };
    const taken = W.lm()._lmSpecClickAt(canvas, 300, 200);
    check('P1 spectating, living P2 selected: a tap on the game is no follow pick (the aim of P2 stays)', taken === false && picked === 0 && !W.lm()._cursorCalls && W.lm().clientX === 0);
    picked = 0; W.state({ main: 'spectating', focus: 0 }); W.lm()._lmSpecCellPick = () => { picked++; };
    check('P1 spectating, no unit selected: a tap still picks the player to follow', W.lm()._lmSpecClickAt(canvas, 300, 200) === true && picked === 1);
  }
}

// ── never hide player UI (AGENTS.md): the target HUD is moved on phones, not display:none
{
  const css = cutIn(mob, "css.textContent =", 'document.head.appendChild(css);', 'LMmobile.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/'\s*\+\s*'/g, '');
  const rules = css.match(/[^'{}]*#target-(panel-)?hud[^'{}]*\{[^}]*\}/g) || [];
  check('phone CSS: the target HUD is placed (top centre), not hidden', rules.length > 0 && rules.every(r => !/display\s*:\s*none/.test(r.slice(r.indexOf('{')))) && rules.some(r => /top:(24px|var\(--lm-ph-t0,24px\))/.test(r)), rules.join(' '));
}

console.log(fail ? fail + ' check(s) failed' : 'all phone extras checks passed');
process.exit(fail ? 1 : 0);
