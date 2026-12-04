/* The Tools tab buttons that became settings, with the real code of ogario/ogario.v4.js and
 * LMexpress/LMexpress.js: "Rounded / Square HUD" is the theme option hudRoundedCorners (Theme >
 * HUD, rounded by default: its corners, the switch, the one-time carry of the old MAINBTBtn key),
 * "Show Timer Calc." (later the stats option showStopwatch) is removed with its stopwatch: old saved
 * values are ignored and the old TIMEcalBtn key is deleted on load.
 * node developers/tests/toolstab.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
const { readSource: _lmReadSource, readEveryModule } = sourcePaths;

const main = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
const lmx = _lmReadSource('LMexpress/LMexpress.js').replace(/\r\n/g, '\n');
/* "no X" checks: every module, the feature-loaded ones too (the bundle above leaves them out) */
const allMods = readEveryModule();
const cutIn = (src: string, a: string, b: string): string => { const i = src.indexOf(a), j = src.indexOf(b, i + a.length); if (i < 0 || j < 0) throw new Error('not found: ' + a); return src.slice(i, j); };
const cut = (a: string, b: string): string => cutIn(main, a, b);
let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

interface MemStorage {
    getItem(k: string): string | null;
    setItem(k: string, v: string): void;
    removeItem(k: string): void;
    _map: Map<string, string>;
}
function makeStorage(): MemStorage {
    const m = new Map<string, string>();
    return { getItem: k => (m.has(k) ? m.get(k)! : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, _map: m };
}
const readJSON = (ls: MemStorage) => (k: string, d: unknown): unknown => { try { const v = ls.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } };

/* ═══ Rounded corners (theme) ═══ */
const themeDefs = vm.runInNewContext('(function(){' + cut('var defaultSettings = {', '\n/* The shipped theme defaults') + '; return defaultSettings; })()', { window: {} }) as Record<string, unknown>;
check('theme default: rounded corners (hudRoundedCorners true)', themeDefs.hudRoundedCorners === true);
const valueCtx: {
    LM_THEME_DEFAULTS: Record<string, unknown>;
    LM_THEME_SCHEMA: Record<string, unknown>;
    lmSchemaFit: (r: unknown, n: unknown) => unknown;
    LM_THEME_COLOR: RegExp;
    lmThemeValue?: (k: string, v: unknown) => unknown;
} = { LM_THEME_DEFAULTS: themeDefs, LM_THEME_SCHEMA: {}, lmSchemaFit: (_r, n) => n, LM_THEME_COLOR: /x/ };
vm.createContext(valueCtx);
vm.runInContext(cut('function lmSchemaBoolean(', '\nfunction lmSettingValue(') + '\n' + cut('function lmThemeValue(', '\ncimg2 = new Image;'), valueCtx);
check('theme schema: a boolean (stored, imported, profiles, Theme Workshop)', valueCtx.lmThemeValue!('hudRoundedCorners', true) === true &&
    valueCtx.lmThemeValue!('hudRoundedCorners', 'false') === false && valueCtx.lmThemeValue!('hudRoundedCorners', 1) === undefined);
/* after the HUD scale and the HUD text size slider that sits next to it */
check('Theme > HUD: a switch after the HUD scale', /addSliderBox\('#theme-hud', 'hudScale'[^\n]*\n(?:[^\n]*\n){0,4}?\s*this\.addThemeCheckBox\('#theme-hud', 'hudRoundedCorners', 'setHudCorners'\);/.test(main));
check('setHud applies the corners (setTheme: start, profiles, theme packages, presets)', /setHud\(\) \{[^}]*this\.setHudCorners\(\);/.test(main));

function loadTheme(storedTheme: Record<string, unknown> | null, oldKey?: string, full?: boolean) {
    const ls = makeStorage();
    if (storedTheme) ls.setItem('ogarioThemeSettings', JSON.stringify(storedTheme));
    if (oldKey !== undefined) ls.setItem('MAINBTBtn', oldKey);
    if (full) { const set = ls.setItem.bind(ls); ls.setItem = (k, v) => { if (k === 'ogarioThemeSettings') throw new Error('QuotaExceededError'); set(k, v); }; }
    const d = Object.assign({}, themeDefs);
    const ctx = {
        window: { localStorage: ls }, JSON, Object, $: { extend: Object.assign },
        defaultSettings: d, ogario: {}, defaultmapsettings: undefined,
        readLocalStorageJSON: readJSON(ls), lmThemeValue: valueCtx.lmThemeValue,
        /* the old Chat Position move into the HUD layout (settingsmerge.js tests it): nothing to move here */
        lmHudAdoptOld: () => false
    };
    vm.createContext(ctx);
    const St = vm.runInContext('({\n' + cut('        loadThemeSettings() {', '        /* Hotkey (no default key): enlarge the minimap') + '\n})', ctx) as { loadThemeSettings(): void };
    St.loadThemeSettings();
    return { d, ls, saved: JSON.parse(ls.getItem('ogarioThemeSettings') || 'null') as Record<string, unknown> | null };
}
let t = loadTheme({ hudColor: 'rgba(0,0,0,0.4)' }, 'true');
check('carry: a player who chose Rounded HUD keeps rounded', t.d.hudRoundedCorners === true);
check('carry: saved in the theme, the old key gone', !!(t.saved && t.saved.hudRoundedCorners === true && t.ls.getItem('MAINBTBtn') === null));
t = loadTheme(null, 'true');
check('carry: also without a saved theme', !!(t.d.hudRoundedCorners === true && t.saved && t.saved.hudRoundedCorners === true));
t = loadTheme({}, 'false');
check('carry: Square HUD stays square, saved, the old key gone', !!(t.d.hudRoundedCorners === false && t.saved && t.saved.hudRoundedCorners === false && t.ls.getItem('MAINBTBtn') === null));
t = loadTheme({ hudRoundedCorners: false }, 'true');
check('carry: once: a saved theme choice wins over the old key', t.d.hudRoundedCorners === false && t.ls.getItem('MAINBTBtn') === null);
t = loadTheme({ hudRoundedCorners: true });
check('no old key: the saved choice loads', t.d.hudRoundedCorners === true);
t = loadTheme({}, 'true', true);
check('full storage: the old key stays for the next start', t.d.hudRoundedCorners === true && t.ls.getItem('MAINBTBtn') === 'true');

class FakeEvent {
    type: string;
    bubbles: boolean;
    constructor(type: string, init?: { bubbles?: boolean }) {
        this.type = type;
        this.bubbles = !!(init && init.bubbles);
    }
}
interface CornerStyleEl {
    id: string | undefined;
    css: string;
    text(s: string): CornerStyleEl;
}
function corners(rounded: boolean, opt: { cb?: { checked: boolean; dispatchEvent?: (e: unknown) => void }; rncn?: boolean } = {}) {
    const props: Record<string, string> = {}, appended: CornerStyleEl[] = [], events: FakeEvent[] = [];
    let notified = 0;
    const cb = opt.cb ? { checked: opt.cb.checked, dispatchEvent: (e: FakeEvent) => { events.push(e); } } : null;
    let rncn = !!opt.rncn;
    const doc = {
        documentElement: { style: { setProperty: (k: string, v: string) => { props[k] = v; } } },
        getElementById: (id: string) => (id === 'hudRoundedCorners' ? cb : id === 'RNCN' && rncn ? {} : null)
    };
    const $ = (sel: string) => {
        if (sel === 'head') return { append: (el: CornerStyleEl) => { appended.push(el); rncn = true; } };
        const o: CornerStyleEl = { id: (/id="([^"]+)"/.exec(sel) || [])[1], css: '', text(s: string) { this.css = s; return this; } };
        return o;
    };
    const ctx = { document: doc, $, Event: FakeEvent, defaultSettings: { hudRoundedCorners: rounded }, window: { lmThemeChanged: () => { notified++; } } };
    vm.createContext(ctx);
    const St = vm.runInContext('({\n' + cut('        setHudCorners() {', '        setHudColors() {') + '\n})', ctx) as { setHudCorners(): void };
    St.setHudCorners();
    return { props, appended, events, cb, notified };
}
let c = corners(false);
check('square: --lm-radius 0px, --lm-radius-s 0px', c.props['--lm-radius'] === '0px' && c.props['--lm-radius-s'] === '0px');
check('the corner stylesheet everywhere the old button reached (menu, buttons, fields, HUD boxes, minimap)', c.appended.length === 1 && c.appended[0].id === 'RNCN' &&
    ['.agario-panel', '#main-menu', '.btn', '.form-control', '#chat-box', '#stats-hud', '#time-hud', '.menu-tabs', '#leaderboard-hud', '#top5-hud', '#minimap-hud', '#menu-footer', '.agario-profile-picture']
        .every(s => c.appended[0].css.indexOf(s) >= 0) && /border-radius:var\(--lm-radius\)!important/.test(c.appended[0].css));
check('open Legend pages are told (theme bridge)', c.notified === 1);
c = corners(true);
check('rounded: --lm-radius 10px, --lm-radius-s 6px', c.props['--lm-radius'] === '10px' && c.props['--lm-radius-s'] === '6px');
c = corners(true, { rncn: true });
check('the stylesheet is added once', c.appended.length === 0 && c.props['--lm-radius'] === '10px');
c = corners(true, { cb: { checked: false } });
check('a value set elsewhere moves the switch with a change that does not bubble (no save, no setSettings)', c.cb!.checked === true && c.events.length === 1 && c.events[0].type === 'change' && c.events[0].bubbles === false);
c = corners(false, { cb: { checked: false } });
check('the switch already right: no event', c.events.length === 0);

/* ═══ Stopwatch: removed (owner) ═══ */
const defs = vm.runInNewContext('(function(){' + cut('var defaultmapsettings = {', '\nvar ') + '; return defaultmapsettings; })()', { window: {}, navigator: { userAgent: '' } }) as Record<string, unknown>;
check('no showStopwatch setting', !('showStopwatch' in defs) && !/"showStopwatch"|case 'showStopwatch'/.test(main));

function load(stored: Record<string, unknown> | null, oldKey?: string) {
    const ls = makeStorage();
    if (stored) ls.setItem('ogarioSettings', JSON.stringify(stored));
    if (oldKey !== undefined) ls.setItem('TIMEcalBtn', oldKey);
    const ms = Object.assign({}, defs);
    const ctx = {
        window: { localStorage: ls }, JSON, Object,
        defaultmapsettings: ms, defaultSettings: {}, ogario: {},
        readLocalStorageJSON: readJSON(ls),
        lmSettingValue: (k: string, v: unknown) => (typeof v === typeof defs[k] ? v : undefined),
        lmStoredObjectView: vm.runInNewContext('(' + cut('function lmStoredObjectView(', '\n}') + '\n})'), lmFoldVideoVolume: () => false, lmFoldLegacySettings: () => false, lmRenderBackendNote: () => false, lmHudAdoptOld: () => false, lmEndPerfMode: () => false, lmSettingsUserView: () => ms, lmSettingsCommit: () => { }, _lmSettingsSeen: null
    };
    vm.createContext(ctx);
    const app = vm.runInContext('({\n' + cut('        loadSettings() {', '        exportSettings() {') + '\n})', ctx) as { loadSettings(): void };
    app.loadSettings();
    return { ms, ls };
}
const r1 = load({ showMass: true, showStopwatch: true }, 'true');
check('load: an old saved stopwatch is ignored, the old TIMEcalBtn key deleted, other settings load', !('showStopwatch' in r1.ms) && r1.ms.showMass === true && r1.ls.getItem('TIMEcalBtn') === null);
const r2 = load(null, 'false');
check('load: the old key is deleted also without saved settings', !('showStopwatch' in r2.ms) && r2.ls.getItem('TIMEcalBtn') === null);
/* the stopwatch's own names in no module; its generic function names only where it lived (deathrecap.js has a local stopTimer of its own) */
check('LMexpress: no stopwatch panel, timer functions or TimerLM state', !/timertools-hud|lmShowStopwatch|TimerLM|lmx\.ex\.(start|pause|stop)Timer|"TIMEcalBtn"/.test(allMods) &&
    !/function (startTimer|stopTimer|clearTimer|displayTimer)\(/.test(lmx));

/* ═══ Tools tab: the buttons are gone, Hide Everything is right of Hide Shortcuts ═══ */
const tools = cutIn(lmx, "'<button id=\"SHOSHOBtn\"", "'<button id=\"OpenuserScripts\"");
check('no Rounded / Square HUD or Show Timer Calc. button', !/id="(MAINBTBtn|TIMEcalBtn)"|#(MAINBTBtn|TIMEcalBtn)/.test(allMods));
const ids = (tools.match(/<button id="([^"]+)"/g) || []).map(s => s.slice(12, -1));
check('row 1: Hide Shortcuts | Hide Everything', ids.join(',') === 'SHOSHOBtn,HideAllBthn' && /id="HideAllBthn"[^>]*class="btn btn-sm btn-danger"[^>]*width: 49\.5%[^>]*margin-left: 0\.5%/.test(tools));

console.log(fail ? 'RESULT: FAIL (' + fail + ')' : 'RESULT: PASS');
process.exit(fail ? 1 : 0);
