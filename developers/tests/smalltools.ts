/* Small tools and accessibility: the key check, debug info redaction, radial sector choice
 * and the accessibility helpers (pure parts of ogario/modules/smalltools.js
 * and ogario/modules/accessibility.js, loaded in a vm without a document).
 * node developers/tests/smalltools.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import vm = require('vm');
import path = require('path');
import i18n = require('./lib/i18n-env');
import fakedom = require('./lib/fakedom');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const { makeEnv } = fakedom;

const dir = _lmResolvePath('ogario/' + 'modules');

interface SmallToolsCore {
    pickSector(dx: unknown, dy: unknown, count: number, dead: number): number;
    sectorAngle(i: number, n: number): number;
    cleanRadial(raw: unknown, exists?: (id: string) => boolean): string[];
    redact(text: unknown, secrets?: Array<string | null | undefined>, opts?: { keepHosts?: boolean }): string;
    cleanShotOpts(raw: unknown): Record<string, boolean>;
}
interface SmallToolsApi {
    _core: SmallToolsCore;
    open(): void;
    toggle(k?: string): void;
    radialDown(): void;
    radialUp(): void;
    shotToggle(): void;
    capture(): void;
    jump(id: string): boolean;
    keyCheck(k: string): { level: string; what: string; msg: string } | null;
}
interface A11yCore {
    cleanScale(v: unknown): number;
    scaleRule(sel: string, from: number, to: number): string;
}
interface A11yCtx {
    console: Console;
    window?: A11yCtx;
    LMSmallTools?: SmallToolsApi;
    LMAccessibility?: { _core: A11yCore; remeasure(): void };
    LMi18n?: { setLang(lang: string, opts?: { save?: boolean }): void };
}

const ctx: A11yCtx = { console };
ctx.window = ctx;
vm.createContext(ctx);
i18n(ctx as unknown as Parameters<typeof i18n>[0]);
vm.runInContext(fs.readFileSync(path.join(dir, 'smalltools.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(dir, 'accessibility.js'), 'utf8'), ctx);
const C = ctx.LMSmallTools && ctx.LMSmallTools._core;
const A = ctx.LMAccessibility && ctx.LMAccessibility._core;
let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };
if (!C || !A) { console.log('FAIL core helpers not exported'); process.exit(1); }
const J = (x: unknown): string => JSON.stringify(x);

/* ── radial: sector choice ── */
check('radial: up is sector 0 of 8', C.pickSector(0, -100, 8, 20) === 0);
check('radial: right is sector 2 of 8', C.pickSector(100, 0, 8, 20) === 2);
check('radial: down is sector 4 of 8', C.pickSector(0, 100, 8, 20) === 4);
check('radial: left is sector 6 of 8', C.pickSector(-100, 0, 8, 20) === 6);
check('radial: up-right diagonal is sector 1 of 8', C.pickSector(70, -70, 8, 20) === 1);
check('radial: just left of up still sector 0 (wraps)', C.pickSector(-10, -100, 8, 20) === 0);
check('radial: boundary between 0 and 1 (22.5 deg) goes to 1', C.pickSector(Math.sin(Math.PI / 8 + 0.001) * 100, -Math.cos(Math.PI / 8 + 0.001) * 100, 8, 0) === 1);
check('radial: inside the dead zone = none', C.pickSector(5, -5, 8, 20) === -1);
check('radial: no sectors = none', C.pickSector(0, -100, 0, 0) === -1);
check('radial: one sector takes every direction', C.pickSector(-100, 30, 1, 10) === 0);
check('radial: 3 sectors: up 0, lower right 1, lower left 2', C.pickSector(0, -50, 3, 0) === 0 && C.pickSector(50, 40, 3, 0) === 1 && C.pickSector(-50, 40, 3, 0) === 2);
check('radial: bad numbers = centre', C.pickSector('x', null, 8, 10) === -1);
check('radial: sector angle of slot 2/8 is 90 deg', Math.abs(C.sectorAngle(2, 8) - Math.PI / 2) < 1e-9);
for (let n = 1; n <= 8; n++) {
    let ok = true;
    for (let i = 0; i < n; i++) { const a = C.sectorAngle(i, n); if (C.pickSector(Math.sin(a) * 80, -Math.cos(a) * 80, n, 10) !== i) ok = false; }
    check('radial: each centre angle picks its own sector (' + n + ' items)', ok);
}

/* ── radial: stored list ── */
const exists = (id: string): boolean => id !== 'hk-gone';
check('radial store: object form, order kept', J(C.cleanRadial({ v: 1, items: ['hk-split', 'hk-feed'] }, exists)) === J(['hk-split', 'hk-feed']));
check('radial store: plain array accepted', J(C.cleanRadial(['hk-split'], exists)) === J(['hk-split']));
check('radial store: duplicates, junk, the ring itself and removed commands dropped',
    J(C.cleanRadial({ items: ['hk-split', 'hk-split', 5, null, '<b>', 'hk-radialMenu', 'hk-gone', 'split', 'hk-' + 'x'.repeat(60), 'hk-feed'] }, exists)) === J(['hk-split', 'hk-feed']));
check('radial store: at most 8', C.cleanRadial({ items: Array.from({ length: 12 }, (_, i) => 'hk-c' + i) }).length === 8);
check('radial store: garbage gives an empty ring', J(C.cleanRadial('x')) === '[]' && J(C.cleanRadial(null)) === '[]' && J(C.cleanRadial({ items: 'hk-split' })) === '[]');

/* ── the custom macros are removed; the radial menu and the screenshot window are back ── */
{
    const store = new Map<string, string>([['lmRadialMenu', '{"v":1,"items":["hk-split"]}'], ['lmSmallTools', '{"shot":{"lb":true}}'], ['other', 'x']]);
    const node = () => ({ style: {}, classList: { add() { }, remove() { } }, appendChild() { }, addEventListener() { } });
    const c2: {
        console: Console;
        window?: unknown;
        LMSmallTools?: SmallToolsApi;
        LMi18n?: { setLang(lang: string, opts?: { save?: boolean }): void };
        _tab?: number;
        _menu?: number;
        localStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
        document: {
            createElement(): ReturnType<typeof node>;
            getElementById(): null;
            querySelector(sel: string): { click(): void } | null;
            head: ReturnType<typeof node>;
            body: ReturnType<typeof node>;
        };
        addEventListener(): void; removeEventListener(): void; setTimeout(): number;
        application: { showMenu(): void };
    } = {
        console,
        localStorage: { getItem: k => (store.has(k) ? store.get(k)! : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: k => { store.delete(k); } },
        document: { createElement: node, getElementById: () => null, querySelector: sel => (sel.indexOf('og-settings') >= 0 ? { click() { c2._tab = (c2._tab || 0) + 1; } } : null), head: node(), body: node() },
        addEventListener() { }, removeEventListener() { }, setTimeout: () => 0, application: { showMenu() { c2._menu = (c2._menu || 0) + 1; } }
    };
    c2.window = c2;
    vm.createContext(c2);
    i18n(c2 as unknown as Parameters<typeof i18n>[0]);
    for (const f of ['utils/_namespace.js', 'utils/html-escape.js', 'theme/ui-kit.js']) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), c2); /* LM.ui.el */
    vm.runInContext(fs.readFileSync(path.join(dir, 'smalltools.js'), 'utf8'), c2);
    const T = c2.LMSmallTools!;
    check('their stored data (radial commands, screenshot options) is kept at start', store.get('lmRadialMenu') === '{"v":1,"items":["hk-split"]}' && store.get('lmSmallTools') === '{"shot":{"lb":true}}' && store.get('other') === 'x');
    let jumped: boolean | string = false;
    try { jumped = T.jump('showMass'); } catch (e) { jumped = 'threw ' + (e as Error).message; }
    check('jump (Settings search hints): opens the menu at the Settings tab, no error', jumped === true && c2._menu === 1 && c2._tab === 1);
    check('the windows and the ring API are back, Show/hide HUD and Capture stay', typeof T.open === 'function' && typeof T.toggle === 'function' && typeof T.radialDown === 'function' && typeof T.radialUp === 'function' && typeof T.shotToggle === 'function' && typeof T.capture === 'function');
    /* the key check of the Hotkeys window (setHotkey): browser and Legend Mod keys */
    const kw = T.keyCheck('CTRL+W'), kf = T.keyCheck('F11'), ke = T.keyCheck('ESC');
    check('key check: Ctrl+W is kept by the browser (refused), reason from the language pack', !!kw && kw.level === 'block' && kw.what === i18n.t('modules.smalltools.bk.closeTab') && kw.what === 'closes the tab' && kw.msg.indexOf('CTRL+W') >= 0);
    check('key check: F11 may still reach the browser (warning)', !!kf && kf.level === 'warn');
    check('key check: Esc is the menu key (refused)', !!ke && ke.level === 'block' && ke.what === i18n.t('modules.smalltools.usedBy', i18n.t('modules.smalltools.menuEsc')));
    check('key check: plain keys and shortcuts the game takes are fine', T.keyCheck('Q') === null && T.keyCheck('F5') === null && T.keyCheck('CTRL+1') === null);
    c2.LMi18n!.setLang('el', { save: false });
    const kg = T.keyCheck('CTRL+W');
    check('key check: the reason follows the language (Greek)', !!kg && kg.what === i18n.t('modules.smalltools.bk.closeTab', null, 'el') && kg.what !== 'closes the tab');
    c2.LMi18n!.setLang('en', { save: false });
    /* the conflict list of the Hotkeys window is removed */
    check('removed: the conflict list (no conflicts, renderConflicts, refreshConflicts, findConflicts)', !('conflicts' in T) && !('renderConflicts' in T) && !('refreshConflicts' in T) && !('findConflicts' in T._core));
}
{
    const v4 = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
    const a = v4.indexOf('function lmRenameOldHotkeys(map) {'), b = v4.indexOf('\n}', a);
    const hk: Record<string, string> = { R: 'hk-radialMenu', T: 'hk-radialEditor', P: 'hk-screenshotCapture', O: 'hk-screenshotTool', M: 'hk-customMacro1', N: 'hk-customMacro3', B: 'hk-notifCentre', 'ALT+H': 'hk-showHUD', W: 'hk-feed' };
    vm.runInNewContext(v4.slice(a, b + 2) + '\nlmRenameOldHotkeys(hk);', { hk });
    /* Capture and the screenshot window hotkeys were deleted (owner, commit 272832369), so their saved keys are freed too */
    check('a key on the custom macros, the notification centre, Capture and the screenshot window is free again; the radial menu, its editor and Alt+H keys stay', J(hk) === J({ R: 'hk-radialMenu', T: 'hk-radialEditor', 'ALT+H': 'hk-showHUD', W: 'hk-feed' }));
    const hc = _lmReadSource('ogario/hotkeysCommand.js');
    /* the radial menu and its editor keep their own hotkeys (the Command Centre is deleted; the owner
     * keeps the radial pair). Capture screenshot and the screenshot window hotkeys were deleted by
     * the owner (commit 272832369 "remove unused hotkeys"); Capture stays on Alt+H's chip. */
    check('the radial menu and its editor are hotkeys (no default keys); Capture screenshot, the screenshot window, the notification centre and custom macro ones are gone',
        ['hk-radialMenu', 'hk-radialEditor'].every(id => { const i = hc.indexOf("'" + id + "': {"); return i >= 0 && hc.slice(i, i + 200).indexOf("defaultKey: ''") >= 0; }) && !/'hk-(customMacro[1-3]|notifCentre|screenshotCapture|screenshotTool)'/.test(hc) && /'hk-showHUD'/.test(hc) &&
        /LMSmallTools\.toggle\('radial'\)/.test(hc) && !/LMSmallTools\.toggle\('screenshot'\)/.test(hc));
    /* the phone M1-M3 option's label (named by the settings profiles' phone list) is not shipped */
    const en = _lmReadSource('languages/lm-en.js');
    check('removed: the phone custom macro buttons text is not shipped', en.indexOf('pkg.agm.') >= 0 && en.indexOf('pkg.agm.m_macroBtns') < 0);
}

/* ── redaction ── */
const rep = [
    'GET wss://live-arena-12ab.agar.io:443/?token=abcdef123456&party=XYZ failed',
    'https://i.imgur.com/AbCdEf1.png could not load',
    'at https://www.legendmod.ml/ogario/ogario.v4.js:120:5',
    'login {"accessToken":"eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c"}',
    'password=hunter22 uid: 9988776655 user_id=42',
    'mail me at someone@example.com from 192.168.1.20:8080',
    'Bearer abc.def-ghi',
    'session 0123456789abcdef0123456789abcdef ended',
    'player MyNickName died, clan [TAG] ok',
    'TypeError: Cannot read properties of undefined (reading \'x\')'
].join('\n');
const red = C.redact(rep, ['MyNickName', '[TAG]', 'ab', '', null]);
check('redact: token in a query string', red.indexOf('abcdef123456') < 0);
check('redact: game server address', red.indexOf('live-arena') < 0);
check('redact: skin URL', red.indexOf('imgur') < 0 && red.indexOf('AbCdEf1') < 0);
check('redact: known script URL and line kept', red.indexOf('https://www.legendmod.ml/ogario/ogario.v4.js:120:5') >= 0);
check('redact: JWT', red.indexOf('eyJhbGci') < 0 && red.indexOf('SflKxw') < 0);
check('redact: password and ids', red.indexOf('hunter22') < 0 && red.indexOf('9988776655') < 0 && !/user_id=42/.test(red));
check('redact: e-mail and IP', red.indexOf('someone@example.com') < 0 && red.indexOf('192.168.1.20') < 0);
check('redact: bearer token', red.indexOf('abc.def-ghi') < 0);
check('redact: long hex id', red.indexOf('0123456789abcdef0123') < 0);
check('redact: nick and clan tag', red.indexOf('MyNickName') < 0 && red.indexOf('[TAG]') < 0);
check('redact: too-short secrets do not mangle text', red.indexOf('Cannot read properties') >= 0 && red.indexOf('player') >= 0);
check('redact: error text kept', red.indexOf("TypeError: Cannot read properties of undefined (reading 'x')") >= 0);
check('redact: nothing -> empty string', C.redact(null) === '' && C.redact(undefined, null as unknown as undefined) === '');
/* Settings > Copy debug info: server addresses kept, their paths and queries not */
const dbg = C.redact(['Server: wss://live-arena-12ab.agar.io:443/?token=abc123 (agario)', 'Server: wss://203.0.113.9:2001/el-room/SECRETROOM42 (expandingland)',
    'Page: www.legendmod.ml, browser: Mozilla/5.0 (Linux; Android 10) Chrome/120.0.0.0 Mobile', 'skin https://i.imgur.com/AbCdEf1.png failed', 'nick MyNickName'].join('\n'), ['MyNickName'], { keepHosts: true });
check('debug info: game server host and port kept', dbg.indexOf('wss://live-arena-12ab.agar.io:443') >= 0 && dbg.indexOf('wss://203.0.113.9:2001') >= 0);
check('debug info: room path and token gone', dbg.indexOf('SECRETROOM42') < 0 && dbg.indexOf('abc123') < 0);
check('debug info: browser version not taken for an IP', dbg.indexOf('Chrome/120.0.0.0') >= 0);
check('debug info: skin file and nick gone', dbg.indexOf('AbCdEf1') < 0 && dbg.indexOf('MyNickName') < 0);

check('screenshot options: only true counts', J(C.cleanShotOpts({ lb: true, map: 'yes' })) === J({ lb: true, map: false }) && J(C.cleanShotOpts(null)) === J({ lb: false, map: false }));

/* ── HUD hide and the capture with the game canvases on a small page (#74 M1, M2) ── */
interface ShotNode {
    tagName: string; id: string; nodeType: number; textContent: string; title: string; width: number; height: number;
    style: Record<string, string>; parentNode: ShotNode | null; children: ShotNode[]; cls: Set<string>;
    classList: { add(c: string): void; remove(c: string): void; contains(c: string): boolean };
    readonly firstElementChild: ShotNode | null; readonly nextElementSibling: ShotNode | null;
    appendChild(c: ShotNode): ShotNode; removeChild(c: ShotNode): ShotNode; remove(): void;
    addEventListener(): void; removeEventListener(): void; click(): void;
    querySelector(): null; querySelectorAll(): ShotNode[];
    getBoundingClientRect(): { left: number; top: number; width: number; height: number };
    getContext(): ShotCtx;
    ctx2?: ShotCtx;
}
interface ShotCtx { filter: string; fillStyle: string; drawn: string[]; fillRect(): void; save(): void; restore(): void; drawImage(c: ShotNode): void }
function shotPage() {
    const ids = new Map<string, ShotNode>();
    const node = (tag: string, id?: string): ShotNode => {
        const n: ShotNode = {
            tagName: tag.toUpperCase(), id: id || '', nodeType: 1, textContent: '', title: '', width: tag === 'canvas' ? 100 : 0, height: tag === 'canvas' ? 50 : 0,
            style: {}, parentNode: null, children: [], cls: new Set<string>(),
            classList: { add: c => { n.cls.add(c); }, remove: c => { n.cls.delete(c); }, contains: c => n.cls.has(c) },
            get firstElementChild() { return n.children[0] || null; },
            get nextElementSibling() { const p = n.parentNode; return p ? p.children[p.children.indexOf(n) + 1] || null : null; },
            appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = n; n.children.push(c); if (c.id) ids.set(c.id, c); return c; },
            removeChild(c) { n.children.splice(n.children.indexOf(c), 1); c.parentNode = null; if (ids.get(c.id) === c) ids.delete(c.id); return c; },
            remove() { if (n.parentNode) n.parentNode.removeChild(n); },
            addEventListener() { }, removeEventListener() { }, click() { },
            querySelector: () => null, querySelectorAll: () => [],
            getBoundingClientRect: () => ({ left: 0, top: 0, width: n.width, height: n.height }),
            getContext() { const x: ShotCtx = n.ctx2 || { filter: 'none', fillStyle: '', drawn: [], fillRect() { }, save() { }, restore() { }, drawImage(c) { x.drawn.push(c.id); } }; n.ctx2 = x; return x; }
        };
        return n;
    };
    const html = node('html'), body = html.appendChild(node('body')), head = html.appendChild(node('head'));
    const doc = { documentElement: html, body, head, createElement: (t: string) => node(t), getElementById: (id: string) => ids.get(id) || null };
    const hidden = (n: ShotNode): boolean => { for (let p: ShotNode | null = n; p; p = p.parentNode) if (p.cls.has('lm-shot-hide')) return true; return false; };
    const ctx: Record<string, unknown> = {
        console, document: doc, localStorage: { getItem: () => null, setItem() { }, removeItem() { } },
        addEventListener() { }, removeEventListener() { }, setTimeout: () => 0, clearTimeout() { },
        getComputedStyle: (n: ShotNode) => ({ display: n.style.display || 'block', visibility: hidden(n) ? 'hidden' : 'visible', opacity: '1', filter: n.style.filter || 'none', backgroundColor: '' })
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    i18n(ctx as unknown as Parameters<typeof i18n>[0]);
    for (const f of ['utils/_namespace.js', 'utils/html-escape.js', 'theme/ui-kit.js']) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx); /* LM.ui.el */
    vm.runInContext(fs.readFileSync(path.join(dir, 'smalltools.js'), 'utf8'), ctx);
    /* the game: #canvas, the HUD beside it, PixiJS's canvas appended next to #canvas (hidden while it waits) */
    const game = body.appendChild(node('div', 'game')), hud = body.appendChild(node('div', 'hud'));
    const main = game.appendChild(node('canvas', 'canvas'));
    main.style.zIndex = '1';
    const pixi = game.appendChild(node('canvas', 'legendmod-pixi'));
    pixi.style.display = 'none';
    const dr: { canvas: ShotNode; glCanvas: ShotNode | null; _lmPixi: { canvas: ShotNode; state: string } | null } = { canvas: main, glCanvas: null, _lmPixi: null };
    ctx.drawRender = dr;
    return { T: ctx.LMSmallTools as SmallToolsApi & { shotOn(): void; shotOff(): void; compose(): ShotNode | null }, node, game, hud, main, pixi, dr, hidden };
}
{
    const S = shotPage();
    S.T.shotOn();
    check('HUD hide: the HUD is hidden, the game canvas is not', S.hidden(S.hud) && !S.hidden(S.main));
    check('HUD hide started while PixiJS loads: its waiting canvas is not marked hidden (#74 M1)', !S.hidden(S.pixi));
    /* the adoption only shows the canvas again: the GPU scene is seen under the hide */
    S.pixi.style.display = '';
    S.dr.glCanvas = S.pixi;
    S.dr._lmPixi = { canvas: S.pixi, state: 'ready' };
    check('HUD hide: PixiJS adopted under it is visible', !S.hidden(S.pixi));
    S.T.shotOff();
    check('HUD hide left: nothing stays hidden', !S.hidden(S.hud) && !S.hidden(S.pixi));
}
{
    /* the capture (#74 M2): the layers drawn, in order */
    const S = shotPage();
    const drawn = (): string => { const c = S.T.compose(); return c && c.ctx2 ? c.ctx2.drawn.join(',') : 'none'; };
    /* WebGL: its canvas above #canvas; a Replay Studio overlay put after #canvas at its z-index */
    const gl = S.game.appendChild(S.node('canvas', 'gl'));
    gl.style.zIndex = '2';
    S.dr.glCanvas = gl;
    const ov = S.game.appendChild(S.node('canvas', 'rs-ov'));
    ov.style.zIndex = '1';
    const other = S.game.appendChild(S.node('canvas', 'other'));
    other.style.zIndex = '5';
    check('capture without PixiJS: #canvas, the module overlay right above it, then the WebGL cells', drawn() === 'canvas,rs-ov,gl');
    S.T.shotOn();
    check('capture under the HUD hide: the overlay hidden with the HUD is left out', drawn() === 'canvas,gl');
    S.T.shotOff();
    /* PixiJS adopted and presenting: #canvas (filter opacity(0)) and the overlays are in its stage */
    S.pixi.style.display = '';
    S.main.style.filter = 'opacity(0)';
    ov.style.filter = 'opacity(0)';
    S.dr.glCanvas = S.pixi;
    S.dr._lmPixi = { canvas: S.pixi, state: 'ready' };
    check('capture with PixiJS shown: only its canvas, #canvas and the overlay not composed again', drawn() === 'legendmod-pixi');
    /* a frame PixiJS did not present (context lost): its canvas hidden, #canvas shown again */
    S.pixi.style.display = 'none';
    S.main.style.filter = '';
    ov.style.filter = '';
    check('capture with PixiJS not presenting: #canvas and the overlay', drawn() === 'canvas,rs-ov');
}

/* ── accessibility ── */
check('a11y: text scale clamped', A.cleanScale(2) === 1.6 && A.cleanScale(0.5) === 1 && A.cleanScale('x') === 1 && A.cleanScale(1.234) === 1.23);
check('a11y: scale rule keeps the ratio to the parent', A.scaleRule('#x', 0.8, 1.25) === '#x{font-size:100% !important;}' && A.scaleRule('#x', 0, 2) === '');

/* Accessibility runtime lifecycle: one canonical test, no separate historical-source runner. */
{
  interface A11ySuiteRes {
    noTimerDefault: boolean;
    menuApplied: boolean;
    noTimerMenu: boolean;
    hudApplied: boolean;
    hudTimer: boolean;
    hudTimerOne: boolean;
    hudBack: boolean;
    hudTimerStopped: boolean;
    noSymbols: boolean;
    noSymbolApi: boolean;
    otherKeyIgnored: boolean;
    hudAtStart: boolean;
  }
  function suite(src: string): A11ySuiteRes {
    const DEF = { a11yTextScale: 1, a11yHudTextScale: 1 };
    let e = makeEnv(DEF);
    i18n(e.ctx as unknown as Parameters<typeof i18n>[0]);
    e.run(src);
    e.flush();
    const rootStyle = e.doc.documentElement.style;
    const dms = e.ctx.defaultmapsettings as Record<string, unknown>;
    const evts = e.ctx.LMEvents as { emit(n: string, d: unknown): void };
    const AMod = e.ctx.LMAccessibility as { _core: Record<string, unknown>; remeasure(): void };
    const noTimerDefault = e.intervals.size === 0;
    /* a profile sets the menu text size: applied right after the event, still no timer */
    dms.a11yTextScale = 1.3;
    evts.emit('settingsChange', { key: 'a11yTextScale', value: 1.3 });
    e.flush();
    const menuApplied = rootStyle['--lm-font-scale'] === '1.3';
    const noTimerMenu = e.intervals.size === 0;
    /* HUD text size 1.2: applied, and the one timer for HUD parts made later */
    dms.a11yHudTextScale = 1.2;
    evts.emit('settingsChange', { key: 'a11yHudTextScale', value: 1.2 });
    e.flush();
    const hudApplied = rootStyle['--lm-hud-text-scale'] === '1.2';
    const hudTimer = e.intervals.size === 1;
    AMod.remeasure();
    const hudTimerOne = e.intervals.size === 1;
    /* back to 1: timer stopped */
    dms.a11yHudTextScale = 1;
    evts.emit('settingsChange', { key: 'a11yHudTextScale', value: 1 });
    e.flush();
    const hudBack = rootStyle['--lm-hud-text-scale'] === '1';
    const hudTimerStopped = e.intervals.size === 0;
    /* the removed size symbols: an old saved a11yIndicators value adds no canvas, timer or frame hook */
    dms.a11yIndicators = true;
    evts.emit('settingsChange', { key: 'a11yIndicators', value: true });
    e.flush();
    const noSymbols = !e.doc.getElementById('lm-a11y-ind') && e.intervals.size === 0;
    const noSymbolApi = !('frame' in AMod) && !('drawSymbol' in AMod) && !('classify' in AMod._core);
    /* another key: nothing */
    dms.a11yTextScale = 1.5;
    evts.emit('settingsChange', { key: 'showGrid', value: true });
    e.flush();
    const otherKeyIgnored = rootStyle['--lm-font-scale'] === '1.3';

    /* HUD text size already set at start: the timer runs from the start */
    e = makeEnv(Object.assign({}, DEF, { a11yHudTextScale: 1.4 }));
    i18n(e.ctx as unknown as Parameters<typeof i18n>[0]);
    e.run(src);
    e.flush();
    const hudAtStart = e.intervals.size === 1 && e.doc.documentElement.style['--lm-hud-text-scale'] === '1.4';
    return { noTimerDefault, menuApplied, noTimerMenu, hudApplied, hudTimer, hudTimerOne, hudBack, hudTimerStopped, noSymbols, noSymbolApi, otherKeyIgnored, hudAtStart };
  }

  const r = suite(fs.readFileSync(path.join(dir, 'accessibility.js'), 'utf8'));
  check('default text sizes: no setInterval', r.noTimerDefault);
  check('settingsChange a11yTextScale: applied at once, still no timer', r.menuApplied && r.noTimerMenu);
  check('settingsChange a11yHudTextScale 1.2: applied, one timer for HUD parts made later', r.hudApplied && r.hudTimer && r.hudTimerOne);
  check('HUD text size back to 1: applied, timer stopped', r.hudBack && r.hudTimerStopped);
  check('size symbols removed: an old saved a11yIndicators adds nothing', r.noSymbols && r.noSymbolApi);
  check('another key changes nothing', r.otherKeyIgnored);
  check('HUD text size set at start: its timer runs from the start', r.hudAtStart);
}

console.log(fail ? fail + ' FAILED' : 'all passed');
process.exit(fail ? 1 : 0);
