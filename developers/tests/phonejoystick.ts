/* Phone joystick Sensitivity slider and Response curve (LMmobile/LMmobile.js), with the real code
 * in a vm: the prefs are read from lm-mobile-prefs with their old defaults (300, linear) and
 * ranges, and the joystick's virtual cursor is placed from them (distance x sensitivity, the curve
 * scales the distance and keeps the direction).
 * node developers/tests/phonejoystick.js */
'use strict';
import fs = require('fs');
import vm = require('vm');
import path = require('path');

const root = process.env.LM_ROOT || path.join(__dirname, '..', '..');
const mob = fs.readFileSync(path.join(root, 'LMmobile', 'LMmobile.js'), 'utf8').replace(/\r\n/g, '\n');
let fail = 0;
const check = (n: string, c: boolean, info?: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : '  [' + info + ']')); if (!c) fail++; };
/* the file's checked non-null read (mmNeed): a cut that uses it carries it */
const needSrc = (/\n( *function mmNeed\(v\) \{\n[\s\S]*?\n {4}\}\n)/.exec(mob) || ['', ''])[1];
const cutIn = (a: string, b: string): string => {
    const i = mob.indexOf(a), j = mob.indexOf(b, i + a.length);
    if (i < 0 || j < 0) throw new Error('not found in LMmobile.js: ' + a);
    const s = mob.slice(i, j);
    return (s.indexOf('mmNeed(') >= 0 ? needSrc : '') + s;
};
const store = new Map<string, string>();
interface MobilePrefs { jsSensitivity: number; jsResponseCurve: string; stopOnRelease?: boolean }
interface MobCtx {
    console: Console;
    JSON: JSON;
    Math: Math;
    Object: ObjectConstructor;
    Number: NumberConstructor;
    isFinite: typeof isFinite;
    setTimeout(f: () => void): void;
    localStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void };
    window?: MobCtx;
    innerWidth?: number;
    innerHeight?: number;
    JR?: number;
    org?: { x: number; y: number };
    place?: (t: { clientX: number; clientY: number }) => [number, number] | undefined;
    spects?: Array<Record<string, unknown>>;
    multiboxPlayerEnabled?: number | null;
    drawRender?: { camX: number; camY: number };
    legendmod?: Record<string, unknown>;
    mouseAt?: (x: number, y: number) => void;
    canvas?: { addEventListener(t: string, f: (e: { changedTouches: Array<{ identifier: number }> }) => void): void };
}
const ctx: MobCtx = { console, JSON, Math, Object, Number, isFinite, setTimeout(f) { f(); },
    localStorage: { getItem: k => (store.has(k) ? store.get(k)! : null), setItem: (k, v) => { store.set(k, String(v)); } } };
ctx.window = ctx;
vm.createContext(ctx);

// ── prefs
vm.runInContext(cutIn("var PREF_KEY = 'lm-mobile-prefs';", '        function savePrefs'), ctx);
const P = () => vm.runInContext('prefs', ctx) as MobilePrefs;
check('defaults: sensitivity 300, linear curve', P().jsSensitivity === 300 && P().jsResponseCurve === 'linear', JSON.stringify(P()));
store.set('lm-mobile-prefs', JSON.stringify({ jsSensitivity: '450', jsResponseCurve: 'ease' }));
vm.runInContext('readPrefs()', ctx);
check('saved values are read again (450, ease)', P().jsSensitivity === 450 && P().jsResponseCurve === 'ease', JSON.stringify(P()));
store.set('lm-mobile-prefs', JSON.stringify({ jsSensitivity: 5000, jsResponseCurve: 'fast' }));
vm.runInContext('readPrefs()', ctx);
check('sensitivity kept within its slider (600), an unknown curve keeps the default', P().jsSensitivity === 600 && P().jsResponseCurve === 'linear', JSON.stringify(P()));
check('phone settings panel has the slider and the curve choice', /id="lm-js" min="100" max="600" step="25"/.test(mob) && /id="lm-jrc"/.test(mob) && /value="aggressive"/.test(mob));

// ── the virtual cursor of the joystick (mbAimAt / mbAimFromTouch), the real lines
const aimSrc = cutIn('        function mbAimAt(dx, dy) {', '        canvas.addEventListener(\'touchstart\'');
vm.runInContext('var mbAim = null, jId = 1, cellPt = { x: 0, y: 0 }, _lastAim = null; function mouseAt(x, y) { _lastAim = [x, y]; }\n' + aimSrc +
    '\nfunction place(t) { _lastAim = null; if (!mbAimFromTouch(t)) return undefined; return _lastAim; }', ctx);
Object.assign(ctx, { innerWidth: 1000, innerHeight: 800, JR: 55, org: { x: 100, y: 600 } });
const at = (sens: number, curve: string, dx: number, dy: number) => { const p = P(); p.jsSensitivity = sens; p.jsResponseCurve = curve; return ctx.place!({ clientX: 100 + dx, clientY: 600 + dy }); };
let c = at(300, 'linear', 20, 0)!;
check('linear: 20 px right x 300 = 6000 px right of the centre', c[0] === 500 + 6000 && c[1] === 400, c.join());
c = at(100, 'linear', 20, 0)!;
check('sensitivity 100: 2000 px', c[0] === 500 + 2000, c.join());
check('inside the 8 px dead zone nothing moves', at(300, 'linear', 5, 0) === undefined);
const lin = at(300, 'linear', 11, 11)!, ease = at(300, 'ease', 11, 11)!, agg = at(300, 'aggressive', 11, 11)!;
const dir = (p: [number, number]) => Math.atan2(p[1] - 400, p[0] - 500);
check('curves keep the direction', Math.abs(dir(lin) - dir(ease)) < 1e-9 && Math.abs(dir(lin) - dir(agg)) < 1e-9);
const len = (p: [number, number]) => Math.hypot(p[0] - 500, p[1] - 400);
check('a small push: ease and aggressive put the cursor closer than linear', len(ease) < len(lin) && len(agg) < len(ease), [len(lin), len(ease), len(agg)].map(Math.round).join());
c = at(300, 'ease', 80, 0)!;
check('beyond the knob travel every curve is at full distance', Math.abs(c[0] - (500 + 80 * 300)) < 1e-6, c.join());

// ── "View on middle of the players (when close)": the camera (screen centre) is between P1 and P2, so
// the joystick, Stop on release and the editor's pause aim at the cell you control on screen (the
// core's lmPlayerPoint), not the screen centre (P2 ran on toward it: 600 units away)
{
    const hud = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'multibox', 'mb-camera-hud.js'), 'utf8').replace(/\r\n/g, '\n');
    const a = hud.indexOf('function lmPlayerPoint(');
    if (a >= 0) vm.runInContext(hud.slice(a, hud.indexOf('window.lmPlayerPoint = lmPlayerPoint;', a)) + 'window.lmPlayerPoint = lmPlayerPoint;', ctx);
    vm.runInContext('function getActiveSpect(n) { for (var i = 0; i < spects.length; i++) if (spects[i].number === n) return spects[i]; return null; }', ctx);
    /* P2 on screen: (1200 - 600) * 0.5 + 500 = 800, 400 */
    Object.assign(ctx, {
        spects: [{ number: 1, player: true, playerCellIDs: [7], playerX: 1200, playerY: 0, playerMass: 100 }], multiboxPlayerEnabled: 1, drawRender: { camX: 600, camY: 0 },
        legendmod: { play: true, playerCells: [{}], viewXTrue: 0, viewYTrue: 0, playerX: 600, playerY: 0, viewScale: 0.5, canvasWidth: 1000, canvasHeight: 800 }
    });
    const ma = mob.indexOf('        /* the cell you control on screen (the core'), mb = mob.indexOf('\n        }\n', ma);
    if (ma >= 0) vm.runInContext(mob.slice(ma, mb + 11), ctx);
    const moves: Array<[number, number]> = [];
    const prevMouseAt = ctx.mouseAt!;
    ctx.mouseAt = (x, y) => { prevMouseAt(x, y); moves.push([x, y]); };
    const p = at(300, 'linear', 20, 0)!;
    check('joystick 20 px right with P2 controlled: around P2 on screen (800 + 6000), not the screen centre', p[0] === 800 + 6000 && p[1] === 400, p.join());
    /* the real Stop on release (the joystick's touchend) */
    const te = cutIn("        canvas.addEventListener('touchend', function (e) {\n            for (var di = 0; di < e.changedTouches.length; di++) {\n                delete downAt[e.changedTouches[di].identifier];\n                delete restIds[e.changedTouches[di].identifier];\n            }\n            for (var i = 0; i < e.changedTouches.length; i++) {\n                if (e.changedTouches[i].identifier === jId) {", '        canvas.addEventListener(\'touchcancel\'');
    let h: ((e: { changedTouches: Array<{ identifier: number }> }) => void) | null = null; ctx.canvas = { addEventListener: (_t, f) => { h = f; } };
    vm.runInContext('var jId = 1, swFiredAt = 0, downAt = {}, restIds = {}, mbJoySeq = 0, mbStopT = null; function jHide() {} function mbStopClear() {} function mbClearAim() { mbJoySeq++; } function mbFocusSeq() { return 0; } function mbInputStamp() { return { seq: 0, joy: mbJoySeq, slot: null, life: 0, legacyUnit: 0, session: null }; } function mbInputValid() { return true; }\n' + te, ctx);
    P().stopOnRelease = true; moves.length = 0;
    h!({ changedTouches: [{ identifier: 1 }] });
    check('Stop on release with P2 controlled: the cursor goes on P2 (800, 400), it stops', moves.length === 1 && moves[0][0] === 800 && moves[0][1] === 400, moves.join(' / '));
    check("the editor's pause (pauseInput) and Stop on release no longer aim at the screen centre", mob.indexOf('mouseAt(window.innerWidth / 2, window.innerHeight / 2)') < 0 && /pauseInput: function \(\) \{\n\s+releaseHeld\(\);\n\s+mouseAtCell\(\);/.test(mob));
}

interface TouchPt { identifier: number; clientX: number; clientY: number }
interface JoyZone { l: number; t: number; r: number; b: number }

// ── steering thumb and pinch with the real canvas touch listeners (chat dismiss .. pinch end):
// a thumb put back next to a finger resting on the canvas steers (it zoomed: MO-1), two fingers
// landing together still pinch, a late second finger while steering is still no pinch
{
    const src = cutIn('        var chatDismissId =', '        /* ═══════════════════════════════════════════════════════\n         *  HAPTIC FEEDBACK');
    /* zone: a joystick zone of the control editor ({l, t, r, b}), none by default */
    const make = (zone?: JoyZone) => {
        const L: Record<string, Array<(e: unknown) => void>> = {}, log: string[] = []; let now = 0;
        const canvas = { addEventListener(t: string, f: (e: unknown) => void) { (L[t] = L[t] || []).push(f); } };
        const c = {
            console, Math, Object, JSON, isFinite, Date: { now: () => now }, setTimeout: () => 0, clearTimeout() {},
            innerWidth: 800, innerHeight: 400, canvas, addEventListener() {},
            document: { getElementById: (id: string) => (id === 'overlays' ? { style: { display: 'none' }, offsetParent: null, offsetHeight: 0, addEventListener() {} } : null) },
            prefs: { jsSensitivity: 300, swipeSplit: false, targetMode: false, fixedJoystick: false, stopOnRelease: false, jsResponseCurve: 'linear', jsSize: 1 },
            chatOn: false, chatClose() {}, joyZone: zone || null, jShow() {}, jHide() {}, cellPt: { x: 0, y: 0 },
            mouseAt: () => log.push('move'), mouseAtCell() {}, wheel: () => log.push('zoom'),
            tById(list: TouchPt[], id: number | null) { if (id === null) return null; for (const t of list) if (t.identifier === id) return t; return null; },
            dist: (a: TouchPt, b: TouchPt) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
            zP: { classList: { add() {}, remove() {} }, textContent: '' }, zT: null, T: (k: string) => k,
            window: null as unknown,
            _st: null as (() => { jId: number | null; pOn: boolean }) | null
        };
        c.window = c;
        vm.createContext(c);
        /* the real inJoyZone (control editor hooks), outside the cut */
        vm.runInContext(cutIn('        function inJoyZone(x, y) {', '        function layoutRefresh() {'), c);
        vm.runInContext(src + '\nthis._st = function () { return { jId: jId, pOn: pOn }; };', c);
        const fire = (type: string, changed: TouchPt[], target: TouchPt[]) => {
            const e = { type, changedTouches: changed, targetTouches: target, touches: target, cancelable: true, target: canvas,
                _stop: false, preventDefault() {}, stopImmediatePropagation() { this._stop = true; } };
            for (const f of L[type] || []) { f(e); if (e._stop) break; }
        };
        return { fire, log, st: () => c._st!(), at: (t: number) => { now = t; }, T: (id: number, x: number, y: number): TouchPt => ({ identifier: id, clientX: x, clientY: y }) };
    };
    { /* left thumb steers, right thumb rests on the canvas, the left thumb is lifted and put back */
        const h = make(); let A = h.T(1, 100, 300); const B = h.T(2, 700, 300);
        h.at(0); h.fire('touchstart', [A], [A]);
        h.at(500); h.fire('touchstart', [B], [A, B]);
        h.at(1000); h.fire('touchend', [A], [B]);
        h.at(1200); A = h.T(1, 100, 300); h.fire('touchstart', [A], [B, A]);
        h.at(1250); A = h.T(1, 160, 300); h.log.length = 0; h.fire('touchmove', [A], [B, A]);
        const s = h.st();
        check('thumb put back next to a resting finger steers again (no zoom)', s.jId === 1 && !s.pOn && h.log.join() === 'move', JSON.stringify(s) + ' ' + h.log.join());
    }
    { /* two fingers landing 80 ms apart */
        const h = make(); const A = h.T(1, 300, 200); let B = h.T(2, 500, 200);
        h.at(0); h.fire('touchstart', [A], [A]);
        h.at(80); h.fire('touchstart', [B], [A, B]);
        h.at(120); B = h.T(2, 560, 200); h.log.length = 0; h.fire('touchmove', [B], [A, B]);
        const s = h.st();
        check('two fingers landing together pinch (zoom)', s.pOn && s.jId === null && h.log.join() === 'zoom', JSON.stringify(s) + ' ' + h.log.join());
    }
    { /* both fingers in one touchstart */
        const h = make(); const A = h.T(1, 300, 200); let B = h.T(2, 500, 200);
        h.at(0); h.fire('touchstart', [A, B], [A, B]);
        h.at(40); B = h.T(2, 560, 200); h.fire('touchmove', [B], [A, B]);
        check('two fingers in one touchstart pinch', h.st().pOn && h.log.join() === 'zoom', JSON.stringify(h.st()) + ' ' + h.log.join());
    }
    { /* a second finger 500 ms after the steering thumb (a missed Split) */
        const h = make(); let A = h.T(1, 100, 300); const B = h.T(2, 700, 300);
        h.at(0); h.fire('touchstart', [A], [A]);
        h.at(500); h.fire('touchstart', [B], [A, B]);
        h.at(550); A = h.T(1, 100, 360); h.log.length = 0; h.fire('touchmove', [A], [A, B]);
        const s = h.st();
        check('a late second finger while steering is no pinch, the thumb keeps steering', s.jId === 1 && !s.pOn && h.log.join() === 'move', JSON.stringify(s) + ' ' + h.log.join());
    }
    /* a joystick zone set in the control editor: the left 300 px */
    const zone: JoyZone = { l: 0, t: 0, r: 300, b: 400 };
    { /* a slow pinch outside the zone (second finger 400 ms later): neither finger steers, it zooms */
        const h = make(zone); const A = h.T(1, 500, 200); let B = h.T(2, 650, 200);
        h.at(0); h.fire('touchstart', [A], [A]);
        h.at(400); h.fire('touchstart', [B], [A, B]);
        h.at(450); B = h.T(2, 720, 200); h.log.length = 0; h.fire('touchmove', [B], [A, B]);
        const s = h.st();
        check('joystick zone: a slow pinch outside it zooms', s.pOn && s.jId === null && h.log.join() === 'zoom', JSON.stringify(s) + ' ' + h.log.join());
    }
    { /* a thumb put back inside the zone next to a finger resting outside it steers */
        const h = make(zone); let A = h.T(1, 100, 300); const B = h.T(2, 700, 300);
        h.at(0); h.fire('touchstart', [A], [A]);
        h.at(500); h.fire('touchstart', [B], [A, B]);
        h.at(1000); h.fire('touchend', [A], [B]);
        h.at(1200); A = h.T(1, 100, 300); h.fire('touchstart', [A], [B, A]);
        h.at(1250); A = h.T(1, 160, 300); h.log.length = 0; h.fire('touchmove', [A], [B, A]);
        const s = h.st();
        check('joystick zone: a thumb put back inside it next to a resting finger steers (no zoom)', s.jId === 1 && !s.pOn && h.log.join() === 'move', JSON.stringify(s) + ' ' + h.log.join());
    }
    { /* a late second finger while the thumb steers inside the zone */
        const h = make(zone); let A = h.T(1, 100, 300); const B = h.T(2, 700, 300);
        h.at(0); h.fire('touchstart', [A], [A]);
        h.at(500); h.fire('touchstart', [B], [A, B]);
        h.at(550); A = h.T(1, 100, 360); h.log.length = 0; h.fire('touchmove', [A], [A, B]);
        const s = h.st();
        check('joystick zone: a late second finger while steering is no pinch', s.jId === 1 && !s.pOn && h.log.join() === 'move', JSON.stringify(s) + ' ' + h.log.join());
    }
    { /* the thumb put back just outside the zone next to a finger that came down while it steered */
        const h = make(zone); let A = h.T(1, 100, 300); const B = h.T(2, 700, 300);
        h.at(0); h.fire('touchstart', [A], [A]);
        h.at(500); h.fire('touchstart', [B], [A, B]);
        h.at(1000); h.fire('touchend', [A], [B]);
        h.at(1200); A = h.T(1, 310, 300); h.fire('touchstart', [A], [B, A]);
        h.at(1250); A = h.T(1, 360, 280); h.log.length = 0; h.fire('touchmove', [A], [B, A]);
        const s = h.st();
        check('joystick zone: a thumb put back just outside it next to a resting finger is no pinch (no zoom)', !s.pOn && h.log.join() === '', JSON.stringify(s) + ' ' + h.log.join());
        /* both lifted: a slow pinch with fresh fingers zooms again */
        h.at(1400); h.fire('touchend', [A, B], []);
        const C = h.T(3, 500, 200); let D = h.T(4, 650, 200);
        h.at(2000); h.fire('touchstart', [C], [C]);
        h.at(2400); h.fire('touchstart', [D], [C, D]);
        h.at(2450); D = h.T(4, 720, 200); h.log.length = 0; h.fire('touchmove', [D], [C, D]);
        check('joystick zone: after the resting finger lifts, a slow pinch outside it zooms', h.st().pOn && h.log.join() === 'zoom', JSON.stringify(h.st()) + ' ' + h.log.join());
    }
}

// ── #79 stationary thumb rebase, pending non-active, focusSeq race, flick split & delayed stop guards
{
    const src = cutIn('        var chatDismissId =', '        /* ═══════════════════════════════════════════════════════\n         *  HAPTIC FEEDBACK');
    const hud = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'multibox', 'mb-camera-hud.js'), 'utf8').replace(/\r\n/g, '\n');
    const a = hud.indexOf('function lmPlayerPoint(');
    const ptCode = hud.slice(a, hud.indexOf('window.lmPlayerPoint = lmPlayerPoint;', a)) + 'window.lmPlayerPoint = lmPlayerPoint;';
    const mbHelpers = mob.slice(mob.indexOf('        function mbRegistry() {'), mob.indexOf('        function mbCanInteract() {'));
    const L: Record<string, Array<(e: unknown) => void>> = {}, timers = new Map<number, { fn: () => void; at: number }>(); let nextTid = 1, clock = 1000, now = 1000;
    const splits: number[] = [], dblSplits: number[] = [], aimLog: Array<[number, number]> = [], stopLog: number[] = [];
    let canSteer = true;
    const p1 = { play: true, _connectSeq: 1, _lmLife: 1, playerCells: [{}], viewXTrue: 200, viewYTrue: 0, playerX: 200, playerY: 0, viewScale: 0.5, canvasWidth: 1000, canvasHeight: 800 };
    const p2 = { slotId: 2, slotEpoch: 5, number: 1, player: true, connectionGeneration: 3, _lmLife: 2, playerCellIDs: [7], playerX: 1200, playerY: 0, playerMass: 100 };
    const slots: Record<number, typeof p1 | typeof p2> = { 1: p1, 2: p2 };
    const reg = { activeSlot: 1, focusSeq: 1, get: (s: number) => slots[s] || null, isCurrent: (sp: { slotId: number }) => slots[sp.slotId] === sp };
    const canvas = { addEventListener(t: string, f: (e: unknown) => void) { (L[t] = L[t] || []).push(f); } };
    const c: {
        console: Console; Math: Math; Object: ObjectConstructor; JSON: JSON; isFinite: typeof isFinite; Date: { now(): number };
        setTimeout(fn: () => void, ms?: number): number; clearTimeout(id: number): void;
        innerWidth: number; innerHeight: number; canvas: typeof canvas; addEventListener(): void;
        document: { hidden: boolean; getElementById(): null };
        prefs: { jsSensitivity: number; swipeSplit: boolean; targetMode: boolean; fixedJoystick: boolean; stopOnRelease: boolean; jsResponseCurve: string; jsSize: number };
        chatOn: boolean; chatClose(): void; joyZone: null; jShow(): void; jHide(): void; cellPt: { x: number; y: number };
        legendmod: typeof p1; spects: [typeof p2]; multiboxPlayerEnabled: number | null; drawRender: { camX: number; camY: number };
        getActiveSpect(n: number): typeof p2 | null;
        lmMbPlayers: typeof reg; lmMbUnitValid(sp: { slotId: number } | null): boolean; lmMbCanSteer(): boolean;
        isMenuVisible(): boolean; replayBarShown(): boolean; mbEditorOpen(): boolean; _lmEvReplayOn: boolean;
        LMPractice?: { on: boolean } | null;
        application: { split(): void; doubleSplit(): void };
        mouseAt(x: number, y: number): void; mouseAtCell(): void; wheel(): void;
        tById(list: TouchPt[], id: number): TouchPt | null;
        dist(x: TouchPt, y: TouchPt): number;
        zP: { classList: { add(): void; remove(): void }; textContent: string }; zT: null; T(k: string): string;
        window?: unknown;
        _swSwap?: () => void;
        mbRebaseHeldAim?: () => void;
        releaseActions?: () => void;
    } = {
        console, Math, Object, JSON, isFinite, Date: { now: () => now },
        setTimeout(fn, ms) { const id = nextTid++; timers.set(id, { fn, at: clock + (ms || 0) }); return id; },
        clearTimeout(id) { timers.delete(id); },
        innerWidth: 1000, innerHeight: 800, canvas, addEventListener() {},
        document: { hidden: false, getElementById: () => null },
        prefs: { jsSensitivity: 300, swipeSplit: true, targetMode: false, fixedJoystick: false, stopOnRelease: true, jsResponseCurve: 'linear', jsSize: 1 },
        chatOn: false, chatClose() {}, joyZone: null, jShow() {}, jHide() {}, cellPt: { x: 0, y: 0 },
        legendmod: p1, spects: [p2], multiboxPlayerEnabled: null, drawRender: { camX: 600, camY: 0 },
        getActiveSpect: n => (n === 1 ? p2 : null),
        lmMbPlayers: reg, lmMbUnitValid: sp => !!sp && slots[sp.slotId] === sp, lmMbCanSteer: () => canSteer,
        isMenuVisible: () => false, replayBarShown: () => false, mbEditorOpen: () => false, _lmEvReplayOn: false,
        application: { split() { splits.push(reg.activeSlot); }, doubleSplit() { dblSplits.push(reg.activeSlot); } },
        mouseAt: (x, y) => aimLog.push([x, y]), mouseAtCell: () => stopLog.push(reg.activeSlot), wheel() {},
        tById: (list, id) => { for (const t of list) if (t.identifier === id) return t; return null; },
        dist: (x, y) => Math.hypot(x.clientX - y.clientX, x.clientY - y.clientY),
        zP: { classList: { add() {}, remove() {} }, textContent: '' }, zT: null, T: k => k
    };
    c.window = c;
    vm.createContext(c);
    vm.runInContext(ptCode, c);
    vm.runInContext(mbHelpers, c);
    vm.runInContext(cutIn('        function inJoyZone(x, y) {', '        function layoutRefresh() {'), c);
    vm.runInContext(cutIn('        function mbDeferredBlocked() {', '        canvas.addEventListener(\'touchstart\''), c);
    vm.runInContext(src + '\nthis._swSwap = function () { swStart = null; swFiredAt = 0; mbStopClear(); mbRebaseHeldAim(); };', c);
    const fire = (type: string, changed: TouchPt[], target: TouchPt[]) => {
        const e = { type, changedTouches: changed, targetTouches: target, touches: target, cancelable: true, target: canvas,
            preventDefault() {}, stopImmediatePropagation() {} };
        for (const f of L[type] || []) f(e);
    };
    const tick = (ms: number) => { clock += ms; for (const [id, t] of [...timers.entries()]) if (t.at <= clock) { timers.delete(id); t.fn(); } };
    const swapTo = (slot: number, rebase: boolean) => {
        reg.activeSlot = slot;
        c.multiboxPlayerEnabled = slot === 2 ? 1 : null;
        reg.focusSeq++;
        if (rebase) c._swSwap!();
    };

    /* Stationary thumb P1 -> confirmed swap P2: screen center of P1 = 300, P2 = 800; displacement = 20*300 = 6000 */
    const jA = { identifier: 10, clientX: 100, clientY: 600 };
    const jM = { identifier: 10, clientX: 120, clientY: 600 };
    fire('touchstart', [jA], [jA]);
    fire('touchmove', [jM], [jM]);
    check('P1 stationary steer starts at P1 point (300+6000, 400)', aimLog.length === 1 && aimLog[0][0] === 6300 && aimLog[0][1] === 400, JSON.stringify(aimLog));
    aimLog.length = 0;
    canSteer = false; swapTo(2, true);
    check('pending / unsteerable target does not rebase aim prematurely', aimLog.length === 0);
    canSteer = true; c.mbRebaseHeldAim!();
    check('confirmed swap rebases stationary thumb around P2 point (800+6000, 400)', aimLog.length === 1 && aimLog[0][0] === 6800 && aimLog[0][1] === 400, JSON.stringify(aimLog));
    /* Release clears delayed stop? Test stale delayed stop across swap & P1->P2->P1 & respawn & reconnect */
    c.prefs.stopOnRelease = true;
    /* Arm flick + lift thumb within 50ms -> schedules 120ms stopOnRelease timer on P2 */
    swapTo(1, true); now = 2000;
    const f1 = { identifier: 20, clientX: 100, clientY: 500 }, f2 = { identifier: 20, clientX: 180, clientY: 500 };
    fire('touchstart', [f1], [f1]); now += 30; fire('touchend', [f2], []);
    check('normal P1 flick still splits on same focus', splits.length === 1 && splits[0] === 1);
    /* Now test P1 flick aborted when swap to P2 occurs mid-flick */
    now += 200; fire('touchstart', [f1], [f1]); now += 20; swapTo(2, true); fire('touchend', [f2], []);
    check('P1 flick aborted after swap to P2 (zero stale P2 split)', splits.length === 1);
    /* Rapid P1->P2->P1 mid-flick also rejected (focusSeq changed) */
    swapTo(1, true); now += 200; fire('touchstart', [f1], [f1]); swapTo(2, false); swapTo(1, false); now += 20; fire('touchend', [f2], []);
    check('rapid P1->P2->P1 during flick still invalidates stale flick via focusSeq', splits.length === 1);
    /* Delayed stop timer: swaps P1->P2, P1->P2->P1, respawn (_lmLife++), and reconnect (_connectSeq++) all invalidate it */
    const armDelayedStop = () => {
        stopLog.length = 0; swapTo(1, true);
        now += 200; const d1 = { identifier: 30, clientX: 100, clientY: 500 }, d2 = { identifier: 30, clientX: 170, clientY: 500 };
        fire('touchstart', [d1], [d1]); now += 20; fire('touchend', [d2], []);
    };
    armDelayedStop(); tick(120);
    check('delayed stop fires normally on unchanged focus/life/session', stopLog.length === 1);
    armDelayedStop(); swapTo(2, true); tick(120);
    check('delayed stop armed on P1 does not stop P2 after swap', stopLog.length === 0);
    armDelayedStop(); swapTo(2, false); swapTo(1, false); tick(120);
    check('rapid P1->P2->P1 invalidates delayed stop via focusSeq', stopLog.length === 0);
    armDelayedStop(); p1._lmLife++; tick(120);
    check('same slot respawn (_lmLife++) invalidates stale delayed stop', stopLog.length === 0);
    armDelayedStop(); p1._connectSeq++; tick(120);
    check('same server URL reconnect (_connectSeq++) invalidates stale delayed stop', stopLog.length === 0);

    /* MB-M16: deferred flick and stopOnRelease stay suppressed when menu/chat/editor/replay/practice opens mid-flick */
    swapTo(1, true); splits.length = 0; stopLog.length = 0;
    now += 200; fire('touchstart', [f1], [f1]); now += 20;
    c.chatOn = true;
    fire('touchend', [f2], []);
    c.chatOn = false;
    check('MB-M16: chat open before flick release suppresses deferred flick split & stopOnRelease', splits.length === 0 && stopLog.length === 0);

    armDelayedStop();
    c.LMPractice = { on: true };
    tick(120);
    c.LMPractice = null;
    check('MB-M16: Practice open before delayed stop fires suppresses mouseAtCell', stopLog.length === 0);

    /* #79 / MB-M16: releaseActions cancels armed delayed stop when chat opens and closes quickly (<120ms) */
    if (typeof c.releaseActions === 'function') {
        armDelayedStop();
        c.releaseActions();
        tick(120);
        check('MB-M16: releaseActions clears pending stopOnRelease timer without dropping steering', stopLog.length === 0);
    }
}

console.log(fail ? fail + ' FAILED' : 'all phone joystick checks passed');
process.exit(fail ? 1 : 0);
