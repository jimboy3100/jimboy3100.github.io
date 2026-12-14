/* The Delta <-> Legend Mod settings converter page (tools/delta-legendmod-converter/index.html, by New Jack;
 * #242 review CV-R01..R05, fixed in 4e0ade65d). The page's own two scripts run in a vm with a small DOM
 * stand-in: conversions in both directions (actions, current mouse keys and key names, conflicts), honest
 * partial exports (parts with nothing convertible left out, the "Before you import" notes), value checks and
 * clamping, refused colours, fonts and pictures, unsupported fields reported, detection, round trips
 * (Legend Mod export -> Delta -> Legend Mod, Delta -> Legend Mod -> Delta, the page's samples), the page's
 * hotkey, mouse and settings tables against Legend Mod's own (hotkeysCommand, hotkeys-setup, map-settings)
 * and the UI: stale results cleared, late file reads ignored, copy failure reported, text-only report,
 * no network. Follow-up review 7696483844 (CV-R06..R10): unusable profiles, invalid keys and their decided
 * state, command accounting, ghost transparency and late clipboard answers. Follow-up 7701299825 (CV-R11..R14):
 * damaged binding fields, partial known lists, command name ranges both ways, dependent theme values. Synthetic inputs only; no Delta
 * import is run (its side is checked from its export format and its key table, read-only). */
'use strict';
import fs = require('node:fs');
import path = require('node:path');
import vm = require('node:vm');
import assert = require('node:assert/strict');

const root = path.resolve(__dirname, '../..');
const read = (p: string): string => fs.readFileSync(path.join(root, p), 'utf8');
const PAGE = 'tools/delta-legendmod-converter/index.html';
const html = read(PAGE);

type J = null | boolean | number | string | J[] | JObj;
interface JObj { [k: string]: J }
interface Item { group: string; key: string; guess?: boolean; note?: string; reason?: string }
interface Report { converted: Item[]; skipped: Item[]; notes: string[] }
interface RunResult { ok: boolean; error?: string; from?: string; to?: string; output?: JObj; report?: Report; text?: string }
interface ConverterApi { run(input: string, direction?: string): RunResult }

// ---------- a small DOM stand-in ----------
type Listener = (ev: unknown) => void;
class El {
    id = ''; value = ''; className = ''; hidden = false; disabled = false; open = false;
    href = ''; download = ''; files: unknown[] = []; children: El[] = []; parent: El | null = null;
    clicks = 0; selects = 0; removed = false;
    listeners: Record<string, Listener[]> = {};
    private own = '';
    private cls = new Set<string>();
    classList = {
        add: (c: string): void => { this.cls.add(c); },
        remove: (c: string): void => { this.cls.delete(c); },
        contains: (c: string): boolean => this.cls.has(c)
    };
    constructor(readonly tagName: string) { }
    get textContent(): string { return this.own + this.children.map(c => c.textContent).join(''); }
    set textContent(v: string) { this.own = String(v); this.children = []; }
    appendChild(c: El): El { c.parent = this; this.children.push(c); return c; }
    remove(): void { this.removed = true; if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); }
    addEventListener(t: string, f: Listener): void { (this.listeners[t] = this.listeners[t] || []).push(f); }
    fire(t: string, ev: unknown = { preventDefault(): void { } }): void { (this.listeners[t] || []).forEach(f => f(ev)); }
    select(): void { this.selects++; }
    click(): void { this.clicks++; this.fire('click'); }
    all(): El[] { return this.children.reduce<El[]>((a, c) => a.concat([c], c.all()), []); }
}
class FakeReader {
    static made: FakeReader[] = [];
    result: string | null = null;
    file: unknown = null;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onabort: (() => void) | null = null;
    constructor() { FakeReader.made.push(this); }
    readAsText(f: unknown): void { this.file = f; }
}
const byId: Record<string, El> = {};
for (const m of html.matchAll(/<(\w+)\b([^>]*)\bid="([^"]+)"([^>]*)>/g)) {
    const e = new El(m[1]!.toUpperCase()), attrs = m[2]! + m[4]!;
    e.id = m[3]!;
    e.hidden = /\shidden\b/.test(attrs);
    e.disabled = /\sdisabled\b/.test(attrs);
    byId[e.id] = e;
}
byId['direction']!.value = 'auto';
let execResult = false;
const blobs: { parts: string[]; type: string }[] = [], objectUrls: string[] = [], revoked: string[] = [], timers: (() => void)[] = [];
const body = new El('BODY');
const nav: { clipboard?: { writeText(t: string): Promise<void> } } = {};
const sandbox: Record<string, unknown> = {
    document: {
        getElementById: (id: string): El | null => byId[id] || null,
        createElement: (tag: string): El => new El(tag.toUpperCase()),
        body,
        execCommand: (cmd: string): boolean => cmd === 'copy' && execResult
    },
    navigator: nav,
    Blob: class { parts: string[]; type: string; constructor(parts: string[], o: { type: string }) { this.parts = parts; this.type = o.type; blobs.push(this); } },
    URL: {
        createObjectURL: (): string => { const u = 'blob:converter-test/' + objectUrls.length; objectUrls.push(u); return u; },
        revokeObjectURL: (u: string): void => { revoked.push(u); }
    },
    FileReader: FakeReader,
    setTimeout: (f: () => void): number => { timers.push(f); return timers.length; },
    console
};
const ctx = vm.createContext(sandbox);
/* #260 WA-01: the one external script is the shared deferred analytics beacon loader; the converter itself
 * stays inline (core and UI) and runs here without it. */
const external = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]*)"[^>]*>\s*<\/script>/g)].map(m => m[1]);
assert.deepEqual(external, ['/lib/lm-web-analytics.js'], 'the only external script is the analytics beacon loader');
const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].filter(s => !/\bsrc=/.test(s[1]!));
assert.equal(scripts.length, 2,'the page has its converter core and its UI script');
scripts.forEach(s => { assert.equal(s[1]!.trim(), '', 'inline scripts only'); vm.runInContext(s[2]!, ctx, { filename: PAGE }); });
const converter = sandbox['Converter'] as ConverterApi;
const coreSrc = scripts[0]![2]!, uiSrc = scripts[1]![2]!;

// ---------- helpers ----------
/* results cross the vm boundary: copied into this realm so deepStrictEqual compares plain objects */
const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
function conv(input: unknown, direction = 'auto'): RunResult {
    return plain(converter.run(typeof input === 'string' ? input : JSON.stringify(input), direction));
}
function okOut(r: RunResult): JObj {
    assert.ok(r.ok, 'conversion failed: ' + (r.error || ''));
    return r.output!;
}
function obj(v: J | undefined, what: string): JObj {
    assert.ok(v !== null && typeof v === 'object' && !Array.isArray(v), what + ' should be an object');
    return v as JObj;
}
function find(r: RunResult, list: 'converted' | 'skipped', group: string, key: string): Item {
    const it = r.report![list].find(x => x.group === group && x.key === key);
    assert.ok(it, list + ' ' + group + ': ' + key + ' missing; have ' + JSON.stringify(r.report![list].map(x => x.group + ':' + x.key)));
    return it;
}
function skipReason(r: RunResult, group: string, key: string, has: string): void {
    const it = find(r, 'skipped', group, key);
    assert.ok((it.reason || '').includes(has), group + ': ' + key + ' reason "' + it.reason + '" lacks "' + has + '"');
}
function noteOf(r: RunResult, group: string, key: string): string { return find(r, 'converted', group, key).note || ''; }
const notes = (r: RunResult): string => r.report!.notes.join('\n');
const D = (k: string, m = ''): JObj => ({ m, k });

const checks: { kind: 'conversion' | 'UI'; name: string; fn: () => void | Promise<void> }[] = [];
const check = (name: string, fn: () => void): void => { checks.push({ kind: 'conversion', name, fn }); };
const ui = (name: string, fn: () => void | Promise<void>): void => { checks.push({ kind: 'UI', name, fn }); };

// ---------- detection (CV-R03) ----------
check('invalid JSON is refused', () => { const r = conv('{"settings":'); assert.equal(r.ok, false); assert.match(r.error!, /not valid JSON/); });
check('a JSON list is not an export', () => { assert.match(conv('[]').error!, /one JSON object/); });
check('a file with sections of both mods is refused', () => {
    const r = conv({ deltaHotkeys: {}, ogarioHotkeys: {} });
    assert.equal(r.ok, false); assert.match(r.error!, /mixes Delta sections \(deltaHotkeys\) and LegendMod sections \(ogarioHotkeys\)/);
});
check('a theme-only file needs the direction (no guess from a shared key)', () => {
    const f = { version: 1, ogarioThemeSettings: { bgColor: '#000000ff' } };
    assert.match(conv(f).error!, /Choose the direction/);
    assert.deepEqual(okOut(conv(f, 'delta'))['ogarioThemeSettings'], { bgColor: '#000000' });
    assert.deepEqual(okOut(conv({ ogarioThemeSettings: { bgColor: '#000000' } }, 'legendmod')), { version: 1, ogarioThemeSettings: { bgColor: '#000000ff' } });
});
check('a profiles-only file needs the direction', () => {
    assert.match(conv({ ogarioPlayerProfiles: [{ nick: 'A' }] }).error!, /Choose the direction/);
});
check('deltaHotkeys: null is a damaged file, not an empty result', () => {
    assert.match(conv({ version: 1, deltaHotkeys: null }).error!, /"deltaHotkeys" section should be an object/);
});
check('an unknown Delta version is refused', () => { assert.match(conv({ version: 2, settings: { showMass: true } }).error!, /version 2/); });
check('a chosen direction that does not match the file is refused', () => {
    assert.match(conv({ ogarioSettings: { showMass: true } }, 'delta').error!, /choose "LegendMod to Delta"/);
    assert.match(conv({ settings: { showMass: true } }, 'legendmod').error!, /choose "Delta to LegendMod"/);
});
check('an unrelated file and a wrong ogarioHotkeysKnown are refused', () => {
    assert.match(conv({ foo: 1 }).error!, /Not recognised/);
    assert.match(conv({ ogarioHotkeys: {}, ogarioHotkeysKnown: {} }).error!, /ogarioHotkeysKnown" section should be a list/);
});

// ---------- Delta -> Legend Mod hotkeys (CV-R01) ----------
const deltaKeys: JObj = {
    'hk-split': D('SPACE', 'RIGHT MOUSE'), 'hk-switchPlayer': D('TAB', 'KEY4 MOUSE'), 'hk-macroFeed': D('E', 'LEFT MOUSE'),
    'hk-wave': D('', 'MIDDLE MOUSE'), 'hk-feed': D('W', 'KEY5 MOUSE'), 'hk-zoom1': D('NUMPAD1'), 'hk-resetZoom': D('PAGE_UP'),
    'hk-showGrid': D('COMMA'), 'hk-showFood': D('BACK_SPACE'), 'hk-bots-macroFeed': D('CTRL+ALT+PAGE_DOWN'),
    'hk-chatMessage': D('ENTER'), 'hk-doubleSplit': D('')
};
check('Delta to Legend Mod: every mouse button, renamed actions and key names', () => {
    const r = conv({ version: 1, deltaHotkeys: deltaKeys });
    assert.equal(r.to, 'legendmod');
    const out = okOut(r);
    assert.deepEqual(out['ogarioHotkeys'], {
        SPACE: 'hk-split', 'MOUSE RIGHT': 'hk-split', TAB: 'hk-multiboxswap', 'MOUSE 4': 'hk-multiboxswap',
        E: 'hk-macroFeed', 'MOUSE LEFT': 'hk-macroFeed', 'MOUSE WHEEL': 'hk-wave', W: 'hk-feed', 'MOUSE 5': 'hk-feed',
        NUM1: 'hk-zoom1', PGUP: 'hk-resetZoom', ',': 'hk-showGrid', BACKSPACE: 'hk-showFood', 'CTRL+ALT+PGDN': 'hk-bots-macrofeed',
        ENTER: 'hk-chatMessage', 'spec-messageKey': 'ENTER'
    });
    assert.match(noteOf(r, 'hotkeys', 'hk-zoom1 = NUMPAD1'), /LegendMod calls it NUM1/);
    assert.ok(r.report!.converted.every(c => !c.guess), 'no hotkey is a guess');
});
check('Delta to Legend Mod: ogarioHotkeysKnown lists exactly the actions the file decides', () => {
    const known = okOut(conv({ version: 1, deltaHotkeys: deltaKeys }))['ogarioHotkeysKnown'] as string[];
    assert.deepEqual([...known].sort(), ['hk-bots-macrofeed', 'hk-chatMessage', 'hk-doubleSplit', 'hk-feed', 'hk-macroFeed',
        'hk-multiboxswap', 'hk-resetZoom', 'hk-showFood', 'hk-showGrid', 'hk-split', 'hk-wave', 'hk-zoom1']);
});
check('Delta to Legend Mod: two actions on one key or button are reported, the first kept', () => {
    const r = conv({ version: 1, deltaHotkeys: { 'hk-feed': D('W'), 'hk-pause': D('W'), 'hk-split': D('', 'LEFT MOUSE'), 'hk-popSplit': D('', 'LEFT MOUSE') } });
    assert.deepEqual(okOut(r)['ogarioHotkeys'], { W: 'hk-feed', 'MOUSE LEFT': 'hk-split' });
    skipReason(r, 'hotkeys', 'hk-pause = W', 'already used by hk-feed');
    skipReason(r, 'hotkeys', 'hk-popSplit = LEFT MOUSE', 'MOUSE LEFT is already used by hk-split');
});
check('Delta to Legend Mod: a mouse name Delta does not use (MOUSE WHEEL) is reported, not guessed', () => {
    const r = conv({ version: 1, deltaHotkeys: { 'hk-split': D('SPACE', 'MOUSE WHEEL') } });
    assert.deepEqual(okOut(r)['ogarioHotkeys'], { SPACE: 'hk-split' });
    skipReason(r, 'hotkeys', 'hk-split = MOUSE WHEEL', 'unknown Delta mouse button');
});
check('Delta to Legend Mod: Delta-only actions and the placeholder slot are reported', () => {
    const r = conv({ version: 1, deltaHotkeys: { 'hk-switchCamera': D('C'), 'hk-undefined': D('U'), 'hk-transparentSkins': D('T'), 'hk-feed': D('W') } });
    assert.deepEqual(okOut(r)['ogarioHotkeys'], { W: 'hk-feed' });
    skipReason(r, 'hotkeys', 'hk-switchCamera', 'no LegendMod hotkey');
    skipReason(r, 'hotkeys', 'hk-transparentSkins', 'no LegendMod hotkey');
    skipReason(r, 'hotkeys', 'hk-undefined', 'placeholder slot');
});
check('#233: Delta\'s bot splits x2 to x5 are Legend Mod\'s double, triple, 16 and 32 bot splits, both ways', () => {
    const bots: JObj = { 'hk-bots-split-x2': D('F1'), 'hk-bots-split-x3': D('F2'), 'hk-bots-split-x4': D('F3'), 'hk-bots-split-x5': D('F4') };
    const r = conv({ version: 1, deltaHotkeys: bots });
    assert.deepEqual(okOut(r)['ogarioHotkeys'], { F1: 'hk-doubleBotSplit', F2: 'hk-tripleBotSplit', F3: 'hk-splitBot16', F4: 'hk-splitBot32' });
    const back = conv(r.text!);
    assert.equal(back.to, 'delta');
    /* (CV-R12: the round trip's known list holds the four bot splits only: every other action is undecided, left
     * out and reported, not cleared) */
    assert.deepEqual(back.report!.skipped.map((s) => s.group + ':' + /ogarioHotkeysKnown/.test(s.reason || '')), ['hotkeys:true']);
    const dk = okOut(back)['deltaHotkeys'] as Record<string, { k: string }>;
    assert.deepEqual(Object.keys(dk).sort(), Object.keys(bots).sort());
    for (const a of Object.keys(bots)) assert.equal(dk[a] && dk[a].k, (bots[a] as { k: string }).k, a);
});

// ---------- partial and empty input (CV-R02) ----------
check('only unconvertible Delta bindings: no hotkey list that would clear Legend Mod\'s', () => {
    const only = conv({ version: 1, deltaHotkeys: { 'hk-switchCamera': D('C') } });
    assert.equal(only.ok, false); assert.match(only.error!, /Nothing in this export could be converted/);
    skipReason(only, 'hotkeys', 'deltaHotkeys', 'LegendMod keeps its own');
    const out = okOut(conv({ version: 1, deltaHotkeys: { 'hk-switchCamera': D('C') }, settings: { showMass: true } }));
    assert.deepEqual(out, { ogarioSettings: { showMass: true } });
});
check('an empty deltaHotkeys is not a hotkey export', () => {
    const r = conv({ version: 1, deltaHotkeys: {}, settings: { showMass: false } });
    assert.deepEqual(okOut(r), { ogarioSettings: { showMass: false } });
    skipReason(r, 'other', 'deltaHotkeys', 'empty');
});
check('Delta commands: texts and keys carried, an empty text reported', () => {
    const r = conv({ version: 1, deltaHotkeys: { 'hk-feed': D('W'), comm1: { m: '', k: '1', data: 'Feed me!' }, comm2: { m: '', k: '', data: '' }, comm3: { m: '', k: '', data: 'Split!' } } });
    const out = okOut(r);
    assert.deepEqual(out['ogarioCommands'], { comm1: 'Feed me!', comm3: 'Split!' });
    assert.deepEqual(out['ogarioHotkeys'], { W: 'hk-feed', '1': 'hk-comm1' });
    for (const a of ['hk-comm1', 'hk-comm2', 'hk-comm3']) assert.ok((out['ogarioHotkeysKnown'] as string[]).includes(a), a + ' known');
    skipReason(r, 'commands', 'comm2', 'its text is empty in Delta');
});
check('a Delta commands-only export writes only the command texts', () => {
    const r = conv({ version: 1, deltaHotkeys: { comm1: { m: '', k: '1', data: 'Hi' } } });
    assert.deepEqual(okOut(r), { ogarioCommands: { comm1: 'Hi' } });
    skipReason(r, 'hotkeys', 'comm1 key', 'replaces its whole hotkey list');
});
check('Delta to Legend Mod notes: back up first, which parts Legend Mod replaces', () => {
    const r = conv({ version: 1, settings: { showMass: true } });
    assert.match(notes(r), /Back up first/);
    assert.match(notes(r), /replaces each part you leave ticked on import \(here: gameplay settings\)/);
    assert.match(notes(r), /go back to LegendMod's defaults/);
    assert.doesNotMatch(notes(r), /Hotkeys:/);
    assert.match(notes(conv({ version: 1, deltaHotkeys: deltaKeys })), /Hotkeys: the file holds every converted key/);
});

// ---------- settings and theme values (CV-R04) ----------
check('Delta settings: types checked, numbers moved onto Legend Mod\'s range and step, changes listed', () => {
    const r = conv({ version: 1, settings: { jellyPhysics: 'true', macroFeeding: 999, animation: 2, leaderboardLength: 12, hudBlur: 3.6, teamboardLength: '25', showNames: true, autoResp: 'yes', massUpdateInterval: 'x' } });
    assert.deepEqual(okOut(r)['ogarioSettings'], { jellyPhisycs: true, macroFeeding: 160, animation: 5, leaderboardlimit: 10, hudBlur: 4, teamboardlimit: 25, noNames: false });
    assert.match(noteOf(r, 'settings', 'jellyPhysics'), /read as true/);
    assert.match(noteOf(r, 'settings', 'macroFeeding'), /999 changed to 160 \(LegendMod takes 1 to 160 in steps of 1\)/);
    skipReason(r, 'settings', 'autoResp', 'expected true or false');
    skipReason(r, 'settings', 'massUpdateInterval', 'expected a number');
});
check('Delta virus eat and pop sounds fold into virusSound (either on keeps it on)', () => {
    for (const s of [{ virusEatSound: false, virusPopSound: true }, { virusPopSound: true, virusEatSound: false }]) {
        assert.deepEqual(okOut(conv({ version: 1, settings: s }))['ogarioSettings'], { virusSound: true });
    }
    assert.deepEqual(okOut(conv({ version: 1, settings: { virusEatSound: false, virusPopSound: false } }))['ogarioSettings'], { virusSound: false });
});
check('Delta language, unknown settings and an unlisted time format are reported', () => {
    const r = conv({ version: 1, settings: { language: 'en', debug: false, timeHudTemplate: '%H:%M', showTime: true } });
    assert.deepEqual(okOut(r)['ogarioSettings'], { showTime: true });
    skipReason(r, 'settings', 'language', 'voice chat speech language');
    skipReason(r, 'settings', 'debug', 'no LegendMod equivalent');
    skipReason(r, 'settings', 'timeHudTemplate', 'LegendMod offers only these values');
});
check('Delta theme colours: transparency kept, malformed colours and colour names refused', () => {
    const r = conv({ version: 1, ogarioThemeSettings: {
        bgColor: '#000000ff', hudColor: '#00000080', virusColor: '#002f5288', sectorsColor: '#abc', gridColor: 'rgba(1,2,3,.)',
        foodColor: 'red', massColor: 'rgba(1,2,300,1)', namesColor: 'rgba(1,2,3,1.5)', lbFriendColor: '#018cf6ff',
        bColor: '#ff0000ff', sColor: '#00ffffff', btnPrimaryColor: '#505a85ff', ghostCellsColor: '#ffffff7c' } }, 'delta');
    assert.deepEqual(okOut(r)['ogarioThemeSettings'], {
        bgColor: '#000000', hudColor: 'rgba(0,0,0,0.5)', virusColor: 'rgba(0,47,82,0.533)', sectorsColor: '#aabbcc',
        lbTeammateColor2: '#018cf6', enemyBColor: '#ff0000', enemySColor: '#00ffff', btn1Color: '#505a85',
        ghostCellsColor: '#ffffff', ghostCellsAlpha: 0.49 });
    for (const k of ['gridColor', 'foodColor', 'massColor', 'namesColor']) skipReason(r, 'theme', k, 'not a colour this page can read');
    assert.equal(find(r, 'converted', 'theme', 'lbFriendColor').guess, true);
    assert.equal(find(r, 'converted', 'theme', 'bColor').guess, false);
});
check('Delta fonts become Legend Mod font choices; other fonts, Delta file paths and unknown keys reported', () => {
    const r = conv({ version: 1, ogarioThemeSettings: {
        nickfont: 'normal normal 500 2500px/normal Ubuntu', massfont: 'normal normal bold 2500px/normal "Roboto", sans-serif',
        hudFont: 'normal normal 400 2500px/normal Comic Sans', sectorsfont: 'bad', menuBg: 'skins/menu.png',
        customBackground: 'https://example.invalid/bg.png', customMapLogo: '', bordersWidth: 21, foodSize: 60, menuFont2: 'x' } }, 'delta');
    assert.deepEqual(okOut(r)['ogarioThemeSettings'], {
        namesFont: 'ubuntu', namesFontFamily: 'Ubuntu', namesFontWeight: 400, massFont: 'roboto-bold', massFontFamily: 'Roboto',
        massFontWeight: 700, customBackground: 'https://example.invalid/bg.png', customMapLogo: '', bordersWidth: 22, foodSize: 50 });
    assert.match(noteOf(r, 'theme', 'nickfont'), /weight 500 becomes regular \(400\)/);
    skipReason(r, 'theme', 'hudFont', 'offers only the fonts');
    skipReason(r, 'theme', 'sectorsfont', 'font shorthand not recognised');
    skipReason(r, 'theme', 'menuBg', 'a file of Delta');
    skipReason(r, 'theme', 'menuFont2', 'no LegendMod equivalent');
});
check('Delta\'s other fonts (Titillium Web, Exo 2, Play, Press Start 2P, Pacifico) are Legend Mod choices; VCR OSD Mono becomes VT323 with a note', () => {
    const r = conv({ version: 1, ogarioThemeSettings: {
        nickfont: 'normal normal 400 2500px/normal "Titillium Web"', massfont: 'normal normal 600 2500px/normal "Exo 2"',
        sectorsfont: 'normal normal bold 2500px/normal Play', hudFont: 'normal normal 500 2500px/normal "Press Start 2P"',
        miniMapFont: 'normal normal 500 2500px/normal Pacifico', miniMapNickfont: 'normal normal 500 2500px/normal "VCR OSD Mono"' } }, 'delta');
    assert.deepEqual(okOut(r)['ogarioThemeSettings'], {
        namesFont: 'titilliumweb', namesFontFamily: 'Titillium Web', namesFontWeight: 400,
        massFont: 'exo2-bold', massFontFamily: "'Exo 2'", massFontWeight: 700,
        sectorsFont: 'play-bold', sectorsFontFamily: 'Play', sectorsFontWeight: 700,
        hudFont: 'pressstart2p', hudFontFamily: "'Press Start 2P'", hudFontWeight: 400,
        miniMapFont: 'pacifico', miniMapFontFamily: 'Pacifico', miniMapFontWeight: 400,
        miniMapNickFont: 'vt323', miniMapNickFontFamily: 'VT323', miniMapNickFontWeight: 400 });
    assert.match(noteOf(r, 'theme', 'massfont'), /weight 600 becomes bold \(700\)/);
    assert.match(noteOf(r, 'theme', 'hudFont'), /weight 500 becomes regular \(400\): LegendMod has Press Start 2P only in regular/);
    assert.match(noteOf(r, 'theme', 'miniMapNickfont'), /VCR OSD Mono becomes VT323, LegendMod's stand-in for it/);
    assert.equal(noteOf(r, 'theme', 'nickfont'), '');
});
check('profiles: text fields copied, other fields and non-objects reported, replacement noted', () => {
    const r = conv({ version: 1, settings: { showMass: true }, ogarioPlayerProfiles: [{ id: 'p1', nick: 'One', clanTag: '', skinURL: '', color: '#123456', extra: 5 }, 'bad'] });
    /* #242 CV-R06: the damaged entry keeps its place (positions select profiles), as an empty profile */
    assert.deepEqual(okOut(r)['ogarioPlayerProfiles'], [{ id: 'p1', nick: 'One', clanTag: '', skinURL: '', color: '#123456' }, {}]);
    skipReason(r, 'profiles', 'profile 2 (not an object)', 'kept as an empty profile so the others keep their places');
    skipReason(r, 'profiles', 'extra', 'does not store');
    assert.match(noteOf(r, 'profiles', '2 profile(s)'), /replace every profile.*1 of them empty/);
});

// ---------- #242 follow-up review (7696483844): CV-R06 .. CV-R09 ----------
check('CV-R06: a profile list with no usable profile is left out, not a blank replacement (both directions)', () => {
    const d = conv({ version: 1, ogarioPlayerProfiles: [{ nick: 42, unknown: 'x' }] }, 'delta');
    assert.equal(d.ok, false); assert.match(d.error!, /Nothing in this export could be converted/);
    skipReason(d, 'profiles', 'profile 1 nick', 'expected text');
    skipReason(d, 'profiles', 'ogarioPlayerProfiles', 'no usable profile to convert');
    const l = conv({ ogarioPlayerProfiles: [{}] }, 'legendmod');
    assert.equal(l.ok, false);
    skipReason(l, 'profiles', 'profile 1 (no usable nick, clanTag, skinURL or color)', 'not a usable profile');
    assert.deepEqual(okOut(conv({ version: 1, settings: { showMass: true }, ogarioPlayerProfiles: [{ nick: 42 }] }))['ogarioPlayerProfiles'], undefined);
});
check('CV-R06: mixed, deliberately blank and invalid-colour profiles keep their places; defaults reported', () => {
    const r = conv({ version: 1, settings: { showMass: true }, ogarioPlayerProfiles: [
        { nick: 'A', color: '#123456' }, { nick: 5 }, 'x', { nick: '', clanTag: '', skinURL: '', color: '' }, { nick: 'B', clanTag: 'T', skinURL: '', color: 'red' }] });
    assert.deepEqual(okOut(r)['ogarioPlayerProfiles'], [{ nick: 'A', color: '#123456' }, {}, {}, { nick: '', clanTag: '', skinURL: '', color: '' }, { nick: 'B', clanTag: 'T', skinURL: '' }]);
    skipReason(r, 'profiles', 'profile 1 clanTag, skinURL', 'LegendMod fills in its defaults');
    skipReason(r, 'profiles', 'profile 2 (no usable nick, clanTag, skinURL or color)', 'kept as an empty profile');
    skipReason(r, 'profiles', 'profile 3 (not an object)', 'kept as an empty profile');
    skipReason(r, 'profiles', 'profile 5 color', 'is not #rrggbb');
    assert.ok(!r.report!.skipped.some(s => s.key.startsWith('profile 4')), 'the blank profile (empty texts) is a valid one');
    assert.match(notes(r), /Back up first/);
});
check('CV-R07: an invalid Delta key or mouse name is not converted and does not mark its action decided', () => {
    const r = conv({ version: 1, deltaHotkeys: { 'hk-split': D('NOT A KEY'), 'hk-feed': D('W'), 'hk-popSplit': D('', 'BAD MOUSE'), 'hk-pause': D('ALT+X') } });
    const out = okOut(r);
    assert.deepEqual(out['ogarioHotkeys'], { W: 'hk-feed', 'ALT+X': 'hk-pause' });
    assert.deepEqual([...(out['ogarioHotkeysKnown'] as string[])].sort(), ['hk-feed', 'hk-pause']);
    skipReason(r, 'hotkeys', 'hk-split = NOT A KEY', 'not a Delta key name');
    skipReason(r, 'hotkeys', 'hk-popSplit = BAD MOUSE', 'unknown Delta mouse button');
    skipReason(r, 'hotkeys', 'hk-split', 'LegendMod keeps its default key for it');
});
check('CV-R07: keys Legend Mod refuses (browser keys, Esc of Close window) are reported', () => {
    const r = conv({ version: 1, deltaHotkeys: { 'hk-pause': D('ESC'), 'hk-feed': D('CTRL+W'), 'hk-split': D('CTRL+ALT+SPACE') } });
    assert.deepEqual(okOut(r)['ogarioHotkeys'], { 'CTRL+ALT+SPACE': 'hk-split' });
    skipReason(r, 'hotkeys', 'hk-pause = ESC', 'Close window key');
    skipReason(r, 'hotkeys', 'hk-feed = CTRL+W', 'the browser keeps it');
});
check('CV-R07: a Legend Mod key in Delta\'s spelling is refused, no two Delta actions on one key, the action keeps Delta\'s key', () => {
    const r = conv({ ogarioHotkeys: { PGUP: 'hk-split', PAGE_UP: 'hk-feed', 'NOT A KEY': 'hk-pause', 'ALT+X': 'hk-popSplit' } });
    const dh = obj(okOut(r)['deltaHotkeys'], 'dh');
    assert.deepEqual([dh['hk-split'], dh['hk-popSplit']], [D('PAGE_UP'), D('ALT+X')]);
    assert.equal(Object.keys(dh).filter(a => (dh[a] as JObj)['k'] === 'PAGE_UP').length, 1, 'PAGE_UP once');
    assert.ok(!('hk-feed' in dh) && !('hk-pause' in dh), 'an action with only an unconvertible key is not written empty (that cleared its Delta key)');
    skipReason(r, 'hotkeys', 'PAGE_UP = hk-feed', 'it calls this key PGUP');
    skipReason(r, 'hotkeys', 'NOT A KEY = hk-pause', 'not a key name LegendMod gives');
    skipReason(r, 'hotkeys', 'hk-feed', 'Delta keeps its own key');
});
check('CV-R08: Legend Mod commands: every entry accounted for, placeholders and empty texts explicit', () => {
    const r = conv({ ogarioCommands: { comm1: 'hello', comm2: 22, comm3: '', comm4: 'HotKey command', comm51: 'outside', comm01: 'x' } });
    assert.deepEqual(okOut(r), { version: 1, deltaHotkeys: { comm1: { data: 'hello' } } });
    skipReason(r, 'commands', 'comm2', 'expected text, found 22');
    skipReason(r, 'commands', 'comm3', 'empty in LegendMod');
    skipReason(r, 'commands', 'comm4', 'placeholder text');
    skipReason(r, 'commands', 'comm51', 'not a LegendMod command');
    skipReason(r, 'commands', 'comm01', 'not a LegendMod command');
});
check('CV-R08: Delta commands: only canonical names; an empty text says what Legend Mod then has', () => {
    const r = conv({ version: 1, deltaHotkeys: { comm01: { m: '', k: '', data: 'hi' }, comm1: { m: '', k: '', data: 'Feed' }, comm2: { m: '', k: '', data: '' } } });
    assert.deepEqual(okOut(r), { ogarioCommands: { comm1: 'Feed' } });
    skipReason(r, 'commands', 'comm01', 'not a Delta command name');
    skipReason(r, 'commands', 'comm2', 'after a reload comm2 has LegendMod\'s default text');
    const alone = conv({ version: 1, deltaHotkeys: { comm2: { m: '', k: '', data: '' } }, settings: { showMass: true } });
    skipReason(alone, 'commands', 'comm2', 'LegendMod keeps its own text for comm2');
});
check('CV-R09: ghostCellsAlpha checked as Legend Mod\'s theme takes it; the reverse reports its unavoidable loss', () => {
    const bad = conv({ ogarioThemeSettings: { ghostCellsColor: '#00ffff', ghostCellsAlpha: 'bad' } }, 'legendmod');
    assert.deepEqual(obj(okOut(bad)['ogarioThemeSettings'], 'th')['ghostCellsColor'], '#00ffffff');
    skipReason(bad, 'theme', 'ghostCellsAlpha', 'expected a number from 0.01 to 1');
    assert.doesNotMatch(noteOf(bad, 'theme', 'ghostCellsColor'), /ghostCellsAlpha/);
    const str = conv({ ogarioThemeSettings: { ghostCellsColor: '#00ffff', ghostCellsAlpha: '0.5' } }, 'legendmod');
    assert.equal(obj(okOut(str)['ogarioThemeSettings'], 'th')['ghostCellsColor'], '#00ffff80');
    assert.match(noteOf(str, 'theme', 'ghostCellsColor'), /"0\.5" read as 0\.5/);
    const big = conv({ ogarioThemeSettings: { ghostCellsColor: '#00ffff', ghostCellsAlpha: 5 } }, 'legendmod');
    assert.equal(obj(okOut(big)['ogarioThemeSettings'], 'th')['ghostCellsColor'], '#00ffffff');
    assert.match(noteOf(big, 'theme', 'ghostCellsColor'), /5 read as 1/);
    const zero = conv({ version: 1, ogarioThemeSettings: { ghostCellsColor: '#ffffff00' } }, 'delta');
    assert.equal(obj(okOut(zero)['ogarioThemeSettings'], 'th')['ghostCellsAlpha'], 0.01);
    assert.match(noteOf(zero, 'theme', 'ghostCellsColor'), /lowest is 0\.01/);
});
check('an unknown Delta section is reported', () => {
    skipReason(conv({ version: 1, settings: { showMass: true }, extraSection: {} }), 'other', 'extraSection', 'not a Delta settings section');
});

// ---------- Legend Mod -> Delta (CV-R01, CV-R02) ----------
check('Legend Mod to Delta: current mouse keys, key names, LegendMod-only options reported', () => {
    const r = conv({ ogarioHotkeys: {
        SPACE: 'hk-split', 'MOUSE RIGHT': 'hk-split', 'MOUSE 4': 'hk-multiboxswap', 'MOUSE LEFT': 'hk-macroFeed', 'MOUSE WHEEL': 'hk-wave',
        'MOUSE 5': 'hk-feed', NUM1: 'hk-zoom1', PGUP: 'hk-resetZoom', ',': 'hk-showGrid', 'CTRL+ALT+PGDN': 'hk-bots-macrofeed', '3': 'hk-comm3',
        'spec-messageKey': 'ENTER', 'spec-freeSpectate': 'Q', ESC: 'hk-closeWindow', 'CTRL+5': 'hk-comm19' } });
    assert.equal(r.to, 'delta');
    const dh = obj(okOut(r)['deltaHotkeys'], 'deltaHotkeys');
    const expect: JObj = {
        'hk-split': D('SPACE', 'RIGHT MOUSE'), 'hk-switchPlayer': D('', 'KEY4 MOUSE'), 'hk-macroFeed': D('', 'LEFT MOUSE'),
        'hk-wave': D('', 'MIDDLE MOUSE'), 'hk-feed': D('', 'KEY5 MOUSE'), 'hk-zoom1': D('NUMPAD1'), 'hk-resetZoom': D('PAGE_UP'),
        'hk-showGrid': D('COMMA'), 'hk-bots-macroFeed': D('CTRL+ALT+PAGE_DOWN'), comm3: D('3'), 'hk-doubleSplit': D(''), comm14: D('') };
    for (const a of Object.keys(expect)) assert.deepEqual(dh[a], expect[a], a);
    for (const a of ['hk-switchCamera', 'hk-despawn', 'hk-undefined', 'comm15']) assert.ok(!(a in dh), a + ' (no Legend Mod equivalent) is left as Delta has it');
    skipReason(r, 'hotkeys', 'spec-freeSpectate', 'LegendMod-only option');
    skipReason(r, 'hotkeys', 'ESC = hk-closeWindow', 'no Delta action');
    skipReason(r, 'hotkeys', 'CTRL+5 = hk-comm19', 'Delta has commands 0 to 14 only');
    assert.match(notes(r), /an empty one clears that binding in Delta/);
});
check('Legend Mod to Delta: a key and a button on one action are both kept, in either order (review case)', () => {
    for (const hk of [{ SPACE: 'hk-split', 'MOUSE RIGHT': 'hk-split' }, { 'MOUSE RIGHT': 'hk-split', SPACE: 'hk-split' }]) {
        assert.deepEqual(obj(okOut(conv({ ogarioHotkeys: hk }))['deltaHotkeys'], 'dh')['hk-split'], D('SPACE', 'RIGHT MOUSE'));
    }
    const r = conv({ ogarioHotkeys: { 'MOUSE 4': 'hk-multiboxswap', 'MOUSE LEFT': 'hk-macroFeed' } });
    const dh = obj(okOut(r)['deltaHotkeys'], 'dh');
    assert.deepEqual([dh['hk-switchPlayer'], dh['hk-macroFeed']], [D('', 'KEY4 MOUSE'), D('', 'LEFT MOUSE')]);
});
check('Legend Mod to Delta: a second key or button on one action is reported', () => {
    const r = conv({ ogarioHotkeys: { Q: 'hk-feed', W: 'hk-feed', 'MOUSE LEFT': 'hk-split', 'MOUSE RIGHT': 'hk-split' } });
    const dh = obj(okOut(r)['deltaHotkeys'], 'dh');
    assert.deepEqual([dh['hk-feed'], dh['hk-split']], [D('Q'), D('', 'LEFT MOUSE')]);
    skipReason(r, 'hotkeys', 'W = hk-feed', 'already has key Q');
    skipReason(r, 'hotkeys', 'MOUSE RIGHT = hk-split', 'one mouse button per action');
});
check('Legend Mod settings-only export with an old mouse setting writes only that button (review case)', () => {
    const r = conv({ ogarioSettings: { leftClick: 'hk-split', mouseSplit: true } });
    assert.deepEqual(okOut(r), { version: 1, deltaHotkeys: { 'hk-split': { m: 'LEFT MOUSE' } } });
    find(r, 'converted', 'hotkeys', 'MOUSE LEFT = hk-split (old leftClick setting)');
    assert.match(notes(r), /Only the mouse buttons of the old LegendMod mouse settings/);
    assert.equal(conv({ ogarioSettings: { leftClick: 'hk-split', mouseSplit: false } }).ok, false, 'a switched-off old setting is not a binding');
});
check('Legend Mod old mouse settings with a hotkey list: moved as migrateMouseControls does, no double binding', () => {
    const r = conv({ ogarioHotkeys: { SPACE: 'hk-split', 'MOUSE LEFT': 'hk-feed' }, ogarioSettings: {
        mouseSplit: true, leftClick: 'hk-split', mouseFeed: true, rightClick: 'hk-gone', mouseWheelClick: false, middleClick: 'hk-wave',
        mouseCommand4: true, mouse4Click: '' } });
    const dh = obj(okOut(r)['deltaHotkeys'], 'dh');
    assert.deepEqual([dh['hk-split'], dh['hk-feed'], dh['hk-wave']], [D('SPACE', 'LEFT MOUSE'), D(''), D('')]);
    skipReason(r, 'hotkeys', 'MOUSE RIGHT = hk-split (old rightClick setting)', 'already has LEFT MOUSE');
    skipReason(r, 'hotkeys', 'mouse4Click', 'old mouse setting with no command');
    assert.ok(!('settings' in okOut(r)), 'the old mouse settings are not Delta settings');
});
check('Legend Mod commands-only export writes only the texts, not 70 empty bindings (review case)', () => {
    const r = conv({ ogarioCommands: { comm1: 'Hello', comm2: 'HotKey command', comm3: '  ', comm20: 'Far' } });
    assert.deepEqual(okOut(r), { version: 1, deltaHotkeys: { comm1: { data: 'Hello' } } });
    skipReason(r, 'commands', 'comm20', 'Delta has commands 0 to 14 only');
});
check('Legend Mod hotkeys with nothing convertible are left out', () => {
    const only = conv({ ogarioHotkeys: { ESC: 'hk-closeWindow' } });
    assert.equal(only.ok, false);
    skipReason(only, 'hotkeys', 'ogarioHotkeys', 'Delta keeps its own');
    assert.deepEqual(okOut(conv({ ogarioHotkeys: { ESC: 'hk-closeWindow' }, ogarioSettings: { showMass: true } })), { version: 1, settings: { showMass: true } });
});
check('Legend Mod settings to Delta: Delta slider ranges, inverted and folded keys, LegendMod-only sections reported', () => {
    const r = conv({ ogarioSettings: { macroFeeding: 5, animation: 400, virusSound: true, noNames: true, jellyPhisycs: 'false', hudBlur: 7, cellPhysicsMode: 'jelly' }, lang: 'en-US', prefix: '' });
    assert.deepEqual(okOut(r)['settings'], { macroFeeding: 10, animation: 300, virusEatSound: true, virusPopSound: true, showNames: false, jellyPhysics: false, hudBlur: 7 });
    assert.match(noteOf(r, 'settings', 'macroFeeding'), /5 changed to 10 \(Delta takes 10 to 160 in steps of 10\)/);
    skipReason(r, 'settings', 'cellPhysicsMode', 'no Delta equivalent');
    skipReason(r, 'other', 'lang', 'voice chat speech language');
    skipReason(r, 'other', 'prefix', 'LegendMod-only section');
    assert.match(notes(r), /Delta's import changes only the values in this file and keeps the rest/);
});
check('Legend Mod theme to Delta: #rrggbbaa colours, ghost alpha, font choices, picture addresses', () => {
    const r = conv({ ogarioThemeSettings: {
        hudColor: 'rgba(0,0,0,0.72)', enemyBColor: '#FF0A00', lbTeammateColor2: '#018cf6', ghostCellsColor: '#ffffff', ghostCellsAlpha: 0.3,
        namesFont: 'ubuntu-bold', namesFontFamily: 'Ubuntu', namesFontWeight: 700, massFontFamily: 'Roboto', massFontWeight: 650,
        bgColor: 'rgba(1,2,3,.)', sectorsFontSize: 820, menuBg: 'https://example.invalid/m.png', customMapLogo: 'data:image/png;base64,AAAA' } }, 'legendmod');
    assert.deepEqual(okOut(r)['ogarioThemeSettings'], {
        hudColor: '#000000b8', bColor: '#ff0a00ff', lbFriendColor: '#018cf6ff', ghostCellsColor: '#ffffff4d', sectorsfontSize: 820,
        menuBg: 'https://example.invalid/m.png', customMapLogo: 'data:image/png;base64,AAAA',
        nickfont: 'normal normal 700 2500px/normal Ubuntu', massfont: 'normal normal 700 2500px/normal Roboto' });
    skipReason(r, 'theme', 'bgColor', 'not a colour this page can read');
    assert.equal(find(r, 'converted', 'theme', 'lbTeammateColor2').guess, true);
});
check('Legend Mod theme-only: font choice converted, a lone ghostCellsAlpha reported (review case)', () => {
    const r = conv({ ogarioThemeSettings: { namesFont: 'ubuntu-bold', ghostCellsAlpha: 0.3, massFont: 'comic' } }, 'legendmod');
    assert.deepEqual(okOut(r), { version: 1, ogarioThemeSettings: { nickfont: 'normal normal 700 2500px/normal Ubuntu' } });
    skipReason(r, 'theme', 'ghostCellsAlpha', 'used only with ghostCellsColor');
    skipReason(r, 'theme', 'massFont', 'not one of LegendMod\'s font choices');
});
check('Legend Mod\'s added fonts to Delta: quoted families, VT323 back to VCR OSD Mono with a note, no bold where Legend Mod offers none', () => {
    const r = conv({ ogarioThemeSettings: {
        namesFont: 'exo2-bold', massFont: 'pressstart2p', sectorsFont: 'vt323', hudFont: 'pacifico-bold',
        hudFontFamily: 'Pacifico', hudFontWeight: 400, miniMapFontFamily: "'Press Start 2P'", miniMapFontWeight: 400,
        miniMapNickFontFamily: 'VT323', miniMapNickFontWeight: 700 } }, 'legendmod');
    assert.deepEqual(okOut(r)['ogarioThemeSettings'], {
        nickfont: 'normal normal 700 2500px/normal "Exo 2"', massfont: 'normal normal 400 2500px/normal "Press Start 2P"',
        sectorsfont: 'normal normal 400 2500px/normal "VCR OSD Mono"', hudFont: 'normal normal 400 2500px/normal Pacifico',
        miniMapFont: 'normal normal 400 2500px/normal "Press Start 2P"', miniMapNickfont: 'normal normal 700 2500px/normal "VCR OSD Mono"' });
    skipReason(r, 'theme', 'hudFont', 'not one of LegendMod\'s font choices');
    assert.match(noteOf(r, 'theme', 'sectorsFont'), /VT323 becomes Delta's VCR OSD Mono, which it stands in for/);
    assert.match(noteOf(r, 'theme', 'miniMapNickFontFamily'), /VT323 becomes Delta's VCR OSD Mono/);
    const back = conv(okOut(r), 'delta');
    const th = obj(okOut(back)['ogarioThemeSettings'], 'theme');
    assert.deepEqual([th['namesFont'], th['massFont'], th['sectorsFont'], th['hudFont'], th['miniMapFont'], th['miniMapNickFont']],
        ['exo2-bold', 'pressstart2p', 'vt323', 'pacifico', 'pressstart2p', 'vt323'], 'the fonts come back');
});

// ---------- follow-up review 7701299825 (CV-R11..R14) ----------
check('CV-R11: a Delta key or mouse field of another type is reported, never read as unbound; the valid field is kept; an explicit "" still unbinds', () => {
    const r = conv({ version: 1, deltaHotkeys: { 'hk-split': { k: 42, m: false }, 'hk-feed': { k: 'W', m: '' }, 'hk-pause': { k: 'P', m: 7 },
        'hk-showMass': { k: '', m: '' }, 'hk-showNames': {}, 'hk-showFood': { k: null, m: '' }, comm1: { k: 5, m: '', data: 'hi' }, comm2: { k: '', m: '', data: 'yo' } } });
    const out = okOut(r), known = out['ogarioHotkeysKnown'] as string[];
    assert.deepEqual(out['ogarioHotkeys'], { W: 'hk-feed', P: 'hk-pause' });
    /* hk-split (both fields damaged), hk-showNames (no field), hk-showFood (null key) and hk-comm1 (damaged key) undecided */
    assert.deepEqual([...known].sort(), ['hk-comm2', 'hk-feed', 'hk-pause', 'hk-showMass']);
    skipReason(r, 'hotkeys', 'hk-split k', 'found 42'); skipReason(r, 'hotkeys', 'hk-split m', 'found false');
    skipReason(r, 'hotkeys', 'hk-pause m', 'found 7'); skipReason(r, 'hotkeys', 'hk-showFood k', 'found null');
    skipReason(r, 'commands', 'comm1 k', 'found 5');
    for (const a of ['hk-split', 'hk-showNames', 'hk-showFood', 'hk-comm1']) skipReason(r, 'hotkeys', a, 'keeps its default key');
    assert.deepEqual(out['ogarioCommands'], { comm1: 'hi', comm2: 'yo' });
});
check('CV-R15: a Delta key or mouse field of spaces only is damaged, never a deliberate unbinding; the valid field is kept; spaces around a valid key are reported', () => {
    const r = conv({ version: 1, deltaHotkeys: { 'hk-split': { k: '   ', m: ' ' }, 'hk-feed': { k: 'W', m: '' }, 'hk-pause': { k: ' P ', m: '' }, 'hk-macroFeed': { k: 'E', m: '  ' }, comm2: { k: ' ', m: '', data: 'yo' } } });
    const out = okOut(r), known = out['ogarioHotkeysKnown'] as string[];
    assert.deepEqual(out['ogarioHotkeys'], { W: 'hk-feed', P: 'hk-pause', E: 'hk-macroFeed' });
    /* hk-split (both fields only spaces) and hk-comm2 (a key of spaces) are undecided: Legend Mod keeps their default keys */
    assert.deepEqual([...known].sort(), ['hk-feed', 'hk-macroFeed', 'hk-pause']);
    skipReason(r, 'hotkeys', 'hk-split k', 'only spaces'); skipReason(r, 'hotkeys', 'hk-split m', 'only spaces');
    skipReason(r, 'hotkeys', 'hk-macroFeed m', 'only spaces'); skipReason(r, 'commands', 'comm2 k', 'only spaces');
    for (const a of ['hk-split', 'hk-comm2']) skipReason(r, 'hotkeys', a, 'keeps its default key');
    assert.match(notes(r), /hk-pause key " P " is read as "P"/);
});
check('CV-R12: a partial Legend Mod hotkey list clears only what its known list decides; a full list and an old save clear the rest', () => {
    const partial = conv({ ogarioHotkeys: { SPACE: 'hk-split' }, ogarioHotkeysKnown: ['hk-split'] });
    assert.deepEqual(okOut(partial)['deltaHotkeys'], { 'hk-split': { m: '', k: 'SPACE' } });
    assert.ok(partial.report!.skipped.some((s) => s.group === 'hotkeys' && /ogarioHotkeysKnown/.test(s.reason || '') && s.key.split(', ').includes('hk-feed') && s.key.split(', ').includes('comm0')), 'undecided reported');
    /* a deliberately unbound command (known, no key) is cleared; the undecided ones are not in the file */
    const unbound = okOut(conv({ ogarioHotkeys: { SPACE: 'hk-split' }, ogarioHotkeysKnown: ['hk-split', 'hk-feed', 'hk-comm3'] }))['deltaHotkeys'] as JObj;
    assert.deepEqual(Object.keys(unbound).sort(), ['comm3', 'hk-feed', 'hk-split']);
    assert.deepEqual(unbound['hk-feed'], { m: '', k: '' });
    /* the known list of every action (a full save) and an old save without one: every other Delta action written empty */
    /* (every Legend Mod action name the page's core names: a superset of a full save's list) */
    const lmAll = [...new Set([...coreSrc.matchAll(/'(hk-[\w-]+)'/g)].map((m) => m[1]!))];
    const full = okOut(conv({ ogarioHotkeys: { SPACE: 'hk-split' }, ogarioHotkeysKnown: lmAll.concat(Array.from({ length: 31 }, (_, i) => 'hk-comm' + i)) }))['deltaHotkeys'] as JObj;
    const legacy = conv({ ogarioHotkeys: { SPACE: 'hk-split' } });
    const legacyDh = okOut(legacy)['deltaHotkeys'] as JObj;
    assert.ok(Object.keys(full).length > 50 && Object.keys(legacyDh).length === Object.keys(full).length, 'full ' + Object.keys(full).length + ', legacy ' + Object.keys(legacyDh).length);
    assert.match(notes(legacy), /no "ogarioHotkeysKnown" list/);
    assert.doesNotMatch(notes(partial), /no "ogarioHotkeysKnown" list/);
});
check('CV-R13: Delta commands above comm14 and non-canonical Legend Mod command keys are refused both ways', () => {
    const d = conv({ version: 1, deltaHotkeys: { comm15: { k: 'X', m: '', data: 'outside' }, 'hk-split': D('SPACE') } });
    const dOut = okOut(d);
    assert.equal((dOut['ogarioCommands'] as JObj | undefined)?.['comm15'], undefined);
    assert.ok(!(dOut['ogarioHotkeysKnown'] as string[]).includes('hk-comm15'));
    skipReason(d, 'commands', 'comm15', 'not a Delta command name (comm0 to comm14)');
    const l = conv({ ogarioHotkeys: { SPACE: 'hk-split', '1': 'hk-comm01', '2': 'hk-comm31', '3': 'hk-comm14', '4': 'hk-comm15' } });
    const dh = okOut(l)['deltaHotkeys'] as Record<string, { k: string }>;
    assert.equal(dh['comm14']!.k, '3'); assert.equal(dh['comm1']!.k, '');
    skipReason(l, 'hotkeys', '1 = hk-comm01', 'not a LegendMod command key (hk-comm0 to hk-comm30)');
    skipReason(l, 'hotkeys', '2 = hk-comm31', 'not a LegendMod command key');
    skipReason(l, 'hotkeys', '4 = hk-comm15', 'Delta has commands 0 to 14 only');
});
check('CV-R14: the ghost alpha of an unusable ghost colour and a font family or weight of the wrong type are reported', () => {
    const r = conv({ ogarioThemeSettings: { ghostCellsColor: 'bad', ghostCellsAlpha: 0.4, namesFontFamily: 42, massFontFamily: 'Ubuntu', massFontWeight: 'heavy', bgColor: '#000000' } }, 'legendmod');
    const th = okOut(r)['ogarioThemeSettings'] as JObj;
    assert.equal(th['ghostCellsColor'], undefined); assert.equal(th['nickfont'], undefined);
    skipReason(r, 'theme', 'ghostCellsColor', ''); skipReason(r, 'theme', 'ghostCellsAlpha', 'not a usable colour');
    skipReason(r, 'theme', 'namesFontFamily', 'found 42');
    skipReason(r, 'theme', 'massFontWeight', 'regular (400) used');
    assert.match(String(th['massfont']), /Ubuntu/);
});

// ---------- round trips ----------
const lmExport: JObj = {
    ogarioCommands: { comm1: 'Feed me!', comm2: 'Split!' },
    ogarioHotkeys: { SPACE: 'hk-split', 'MOUSE RIGHT': 'hk-split', W: 'hk-feed', 'MOUSE LEFT': 'hk-macroFeed', TAB: 'hk-multiboxswap',
        'MOUSE 4': 'hk-multiboxswap', 'MOUSE WHEEL': 'hk-wave', 'MOUSE 5': 'hk-popSplit', NUM1: 'hk-zoom1', PGUP: 'hk-resetZoom',
        ',': 'hk-showGrid', '1': 'hk-comm1', ENTER: 'hk-chatMessage', 'spec-messageKey': 'ENTER' },
    ogarioPlayerProfiles: [{ id: 'p1', nick: 'Player One', clanTag: '', skinURL: '', color: '#3633a5' }],
    ogarioSettings: { macroFeeding: 80, animation: 120, noNames: false, virusSound: true, showMass: true, leaderboardlimit: 20 },
    ogarioThemeSettings: { bgColor: '#000000', hudColor: 'rgba(0,0,0,0.72)', ghostCellsColor: '#ffffff', ghostCellsAlpha: 0.3,
        namesFont: 'ubuntu-bold', namesFontFamily: 'Ubuntu', namesFontWeight: 700, enemyBColor: '#ff0a00', bordersWidth: 30 }
};
check('round trip: Legend Mod export -> Delta -> Legend Mod gives back every convertible part', () => {
    const toDelta = conv(lmExport);
    assert.deepEqual(toDelta.report!.skipped, [], 'everything in this export has a Delta equivalent');
    const back = okOut(conv(toDelta.text!));
    for (const k of ['ogarioHotkeys', 'ogarioCommands', 'ogarioSettings', 'ogarioThemeSettings', 'ogarioPlayerProfiles']) assert.deepEqual(back[k], lmExport[k], k);
    const known = back['ogarioHotkeysKnown'] as string[];
    for (const a of Object.values(obj(lmExport['ogarioHotkeys'], 'hk'))) if (a !== 'ENTER') assert.ok(known.includes(a as string), a + ' known');
});
let sampleDelta = '', sampleLm = '';
check('round trip: the page\'s Delta sample -> Legend Mod -> Delta keeps every binding and colour', () => {
    byId['sampleDelta']!.click(); sampleDelta = byId['input']!.value;
    byId['sampleLm']!.click(); sampleLm = byId['input']!.value;
    const src = JSON.parse(sampleDelta) as JObj;
    const lm = conv(sampleDelta);
    const back = okOut(conv(lm.text!));
    const sdh = obj(src['deltaHotkeys'], 'sample'), bdh = obj(back['deltaHotkeys'], 'back');
    for (const a of Object.keys(sdh)) assert.deepEqual(bdh[a], sdh[a], a);
    const st = obj(src['ogarioThemeSettings'], 'theme'), bt = obj(back['ogarioThemeSettings'], 'theme back');
    for (const k of Object.keys(st)) if (/Color$/.test(k) && k !== 'ghostCellsColor') assert.equal(bt[k], st[k], k);
    assert.equal(bt['ghostCellsColor'], '#ffffff7d', 'ghost transparency on Legend Mod\'s 0.01 step');
    const ss = obj(src['settings'], 'settings'), bs = obj(back['settings'], 'settings back');
    for (const k of Object.keys(ss)) if (k !== 'language' && k !== 'debug') assert.equal(bs[k], ss[k], k);
});
check('round trip: the page\'s Legend Mod sample -> Delta -> Legend Mod loses only what Delta lacks', () => {
    const src = JSON.parse(sampleLm) as JObj;
    const d = conv(sampleLm);
    for (const k of ['spec-freeSpectate', 'ESC = hk-closeWindow', 'CTRL+5 = hk-comm19']) find(d, 'skipped', 'hotkeys', k);
    const back = okOut(conv(d.text!));
    const want = Object.assign({}, obj(src['ogarioHotkeys'], 'hk'));
    for (const k of ['spec-freeSpectate', 'ESC', 'CTRL+5']) delete want[k];
    assert.deepEqual(back['ogarioHotkeys'], want);
    assert.deepEqual(back['ogarioCommands'], { comm0: 'Placeholder command', comm1: 'Feed me!', comm11: 'Left!' });
});

// ---------- the page's tables against Legend Mod's own ----------
function block(src: string, start: string, end: string): string {
    const a = src.indexOf(start); assert.ok(a >= 0, start);
    const b = src.indexOf(end, a); assert.ok(b > a, end);
    return src.slice(a, b);
}
check('every Legend Mod action of the page is a command of Legend Mod\'s Hotkeys window, and the reverse', () => {
    const page = new Set([...block(coreSrc, 'var LM_ACTIONS = [', '];').matchAll(/'(hk-[^']+)'/g)].map(m => m[1]!));
    for (let n = 0; n <= 30; n++) page.add('hk-comm' + n);
    const lm = new Set([...read('LMexpress/engine/hotkeysCommand.ts').matchAll(/^(?: {12}|\t{3})'(hk-[A-Za-z0-9-]+)': \{/gm)].map(m => m[1]!));
    assert.deepEqual([...page].filter(a => !lm.has(a)), [], 'page actions Legend Mod does not have');
    assert.deepEqual([...lm].filter(a => !page.has(a)), [], 'Legend Mod hotkeys the page does not offer');
});
check('CV-R07: the page\'s Legend Mod key names are the names getPressedKey gives; its refused keys are setHotkey\'s', () => {
    const hs = read('LMexpress/engine/core/input/hotkeys-setup.ts');
    const gp = block(hs, 'getPressedKey(key) {', "if (key.code === 'Backquote'");
    const names = new Set<string>();
    for (const m of gp.matchAll(/normalKey = (?:\([^)]*\) \? )?(?:'((?:\\.|[^'\\])*)'|"([^"]*)")(?: : '((?:\\.|[^'\\])*)')?;/g)) {
        for (const v of [m[1], m[2], m[3]]) if (v) names.add(v.replace(/\\(.)/g, '$1')); /* '' : var normalKey = '' (no key) */
    }
    for (let n = 0; n <= 9; n++) { names.add('NUM' + n); names.add(String(n)); }
    for (let f = 1; f <= 24; f++) names.add('F' + f);
    for (let c = 65; c <= 90; c++) names.add(String.fromCharCode(c));
    const page = (converter as unknown as { lmKeyNames: string[] }).lmKeyNames;
    assert.deepEqual([...page].sort(), [...names].sort());
    const refused = /\/\^\(([^)]*)\)\$\/\.test\(key\)/.exec(block(hs, 'setHotkey(key, id) {', 'setFreeSpectateKey'));
    assert.ok(refused, 'setHotkey refusal list');
    assert.equal((converter as unknown as { lmRefused: string }).lmRefused, '^(' + refused[1] + ')$');
});
check('the page\'s mouse buttons and old mouse settings match hotkeys-setup (mouseKeys, migrateMouseControls)', () => {
    const hs = read('LMexpress/engine/core/input/hotkeys-setup.ts');
    const keysM = /mouseKeys: \{([^}]*)\}/.exec(hs); assert.ok(keysM, 'mouseKeys');
    const keys: Record<string, string> = {};
    for (const m of keysM[1]!.matchAll(/(\d): '([^']+)'/g)) keys[m[1]!] = m[2]!;
    const page = [...block(coreSrc, 'var MOUSE = [', '];').matchAll(/\{ d: '([^']+)', l: '([^']+)', old: '(\w+)', flag: '(\w+)', def: '([^']*)' \}/g)];
    const old = [...block(hs, 'var old: LmOldMouseControl[] = [', ';').matchAll(/\['(\w+)', '(\w+)', (\d), '([^']*)'\]/g)];
    assert.equal(page.length, 5); assert.equal(old.length, 5);
    for (const o of old) {
        const p = page.find(x => x[4] === o[1]);
        assert.ok(p, o[1]!);
        assert.deepEqual([p[3], p[2], p[5]], [o[2], keys[o[3]!], o[4]], o[1]!);
    }
});
check('the page\'s font list equals LM_THEME_FONTS of theme-presets (keys, stored families, bold)', () => {
    const tp = read('LMexpress/engine/core/settings/theme-presets.ts');
    const lm = [...block(tp, 'var LM_THEME_FONTS', '].map(').matchAll(/\{ key: '(\w+)', family: (?:'([^']*)'|"([^"]*)"), label: '[^']*', bold: (true|false)/g)]
        .map(m => ({ key: m[1]!, family: m[2] !== undefined ? m[2] : m[3]!, bold: m[4] === 'true' }));
    assert.ok(lm.length >= 11, 'LM_THEME_FONTS read');
    assert.deepEqual(plain((converter as unknown as { lmFonts: { key: string; family: string; bold: boolean }[] }).lmFonts), lm);
});
check('the page\'s settings exist in LM_SETTINGS_SCHEMA with its types, ranges and choices', () => {
    const ms = read('LMexpress/engine/core/settings/map-settings.ts');
    const defaults = block(ms, 'var defaultmapsettings', 'var LM_SETTINGS_DEFAULTS');
    const schema: Record<string, string> = {};
    const parts = block(ms, 'var LM_SETTINGS_SCHEMA', 'function lmSchemaDecimals').split(/^ {4}(\w+): \{/m);
    for (let i = 1; i < parts.length; i += 2) schema[parts[i]!] = parts[i + 1]!;
    const entries = [...block(coreSrc, 'var SETTINGS = [', '];').matchAll(/\{ d: '(\w+)'(?:, d2: '\w+')?, l: '(\w+)', t: '([bns])'(?:, lr: \[([^\]]*)\])?([^}]*)\}/g)];
    assert.ok(entries.length > 70, 'settings table read');
    for (const e of entries) {
        const l = e[2]!, rule = schema[l];
        assert.ok(rule !== undefined, l + ' is in LM_SETTINGS_SCHEMA');
        const def = new RegExp('^ {4}' + l + ': ([^,]+),', 'm').exec(defaults);
        assert.ok(def, l + ' has a default');
        if (e[3] === 'b') assert.match(def[1]!, /^(true|false)$/, l + ' is a switch');
        if (e[3] === 'n') {
            assert.match(def[1]!, /^-?\d/, l + ' is a number');
            const range = /range: \[([^\]]+)\]/.exec(rule);
            if (range) assert.equal(e[4]!.replace(/\s/g, ''), range[1]!.replace(/\s/g, ''), l + ' range');
        }
        const choices = /lchoices: \[([^\]]*)\]/.exec(e[5]!);
        if (choices) assert.equal(choices[1]!.replace(/\s/g, ''), (/choices: \[([^\]]*)\]/.exec(rule) || ['', ''])[1]!.replace(/\s/g, ''), l + ' choices');
    }
});

// ---------- the UI (CV-R05) and the page's promises ----------
const input = byId['input']!, output = byId['output']!, status = byId['status']!, report = byId['report']!;
const download = byId['download']!, copyBtn = byId['copy']!, direction = byId['direction']!, fileInput = byId['file']!;
function convertSample(which: 'sampleDelta' | 'sampleLm'): void {
    direction.value = 'auto';
    byId[which]!.click();
    byId['convert']!.click();
    assert.ok(output.value.length > 0 && !download.disabled && !copyBtn.disabled && !report.hidden, 'a result is shown');
}
function assertCleared(what: string): void {
    assert.equal(output.value, '', what + ': output cleared');
    assert.ok(download.disabled && copyBtn.disabled, what + ': Download and Copy disabled');
    assert.ok(report.hidden, what + ': report hidden');
}
const flush = (): Promise<void> => new Promise(r => setImmediate(r));
ui('the page starts with Download and Copy disabled and the report hidden', () => { assertCleared('start'); });
ui('the Delta sample converts, with the "Before you import" list and the author credit on the page', () => {
    convertSample('sampleDelta');
    assert.doesNotMatch(status.className, /error/);
    assert.match(status.textContent, /^Delta to LegendMod: converted \d+, not converted \d+/);
    assert.match(byId['reportBody']!.textContent, /Before you import/);
    assert.ok((JSON.parse(output.value) as JObj)['ogarioHotkeys'], 'a Legend Mod hotkey list');
    assert.match(html, /Author: <a href="https:\/\/github\.com\/newjackagario-hash"[^>]*>New Jack<\/a>/);
});
ui('editing the input clears the old result', () => {
    convertSample('sampleDelta');
    input.value += ' '; input.fire('input');
    assertCleared('edit'); assert.match(status.textContent, /input changed/);
});
ui('changing the direction clears the old result', () => {
    convertSample('sampleLm');
    direction.value = 'legendmod'; direction.fire('change');
    assertCleared('direction'); assert.match(status.textContent, /direction changed/);
});
ui('loading the other sample or clearing clears the old result; Convert on blank says so', () => {
    convertSample('sampleDelta');
    byId['sampleLm']!.click(); assertCleared('other sample');
    convertSample('sampleLm');
    byId['clear']!.click(); assertCleared('clear'); assert.equal(input.value, '');
    byId['convert']!.click(); assertCleared('blank convert');
    assert.match(status.textContent, /Paste an export/); assert.match(status.className, /error/);
});
ui('a failed conversion shows its report and offers nothing to download', () => {
    convertSample('sampleDelta');
    byId['clear']!.click();
    input.value = JSON.stringify({ version: 1, deltaHotkeys: { 'hk-switchCamera': D('C') } }); input.fire('input');
    byId['convert']!.click();
    assert.match(status.textContent, /Nothing in this export could be converted/);
    assert.ok(!report.hidden && download.disabled && copyBtn.disabled && output.value === '');
});
ui('a file read that finishes after a newer one is ignored; a failed read says so', () => {
    convertSample('sampleDelta');
    FakeReader.made.length = 0;
    fileInput.files = [{ name: 'a.json' }]; fileInput.fire('change');
    assertCleared('file chosen');
    fileInput.files = [{ name: 'b.json' }]; fileInput.fire('change');
    const [ra, rb] = FakeReader.made;
    rb!.result = '{"settings":{"showMass":true}}'; rb!.onload!();
    ra!.result = '{"late":true}'; ra!.onload!();
    assert.equal(input.value, '{"settings":{"showMass":true}}'); assert.match(status.textContent, /Loaded b\.json/);
    fileInput.files = [{ name: 'c.json' }]; fileInput.fire('change');
    FakeReader.made[2]!.onerror!();
    assert.equal(input.value, ''); assert.match(status.textContent, /Could not read that file/); assert.match(status.className, /error/);
});
ui('CV-R16: while a chosen file is read, Convert, Download and Copy give nothing of the old input; the read then loads, fails or is cancelled', () => {
    convertSample('sampleDelta');
    FakeReader.made.length = 0;
    const blobsBefore = blobs.length;
    fileInput.files = [{ name: 'new-settings.json' }]; fileInput.fire('change');
    assertCleared('file chosen');
    assert.ok(byId['convert']!.disabled, 'Convert is disabled while the file is read');
    byId['convert']!.click(); download.click(); copyBtn.click();
    assertCleared('Convert pressed during the read'); assert.match(status.textContent, /Still reading the file/);
    assert.equal(blobs.length, blobsBefore, 'no download of the old export');
    const r1 = FakeReader.made[0]!;
    r1.result = '{"settings":{"showMass":true}}'; r1.onload!();
    assert.ok(!byId['convert']!.disabled); assert.match(status.textContent, /Loaded new-settings\.json/);
    byId['convert']!.click();
    assert.match(output.value, /showMass/);
    /* a failed read and an aborted one: Convert again usable, nothing of the old input */
    fileInput.files = [{ name: 'bad.json' }]; fileInput.fire('change');
    FakeReader.made[1]!.onerror!();
    assert.ok(!byId['convert']!.disabled); assert.equal(input.value, ''); assertCleared('failed read');
    fileInput.files = [{ name: 'gone.json' }]; fileInput.fire('change');
    FakeReader.made[2]!.onabort!();
    assert.ok(!byId['convert']!.disabled); assert.match(status.textContent, /Could not read that file/);
    /* a sample cancels a pending read: its late answer changes nothing */
    fileInput.files = [{ name: 'late.json' }]; fileInput.fire('change');
    byId['sampleLm']!.click();
    assert.ok(!byId['convert']!.disabled);
    FakeReader.made[3]!.result = '{"late":true}'; FakeReader.made[3]!.onload!();
    byId['convert']!.click();
    assert.match(status.textContent, /^LegendMod to Delta/);
});
ui('Download saves the result as legendmod-settings.json and frees its address', () => {
    convertSample('sampleDelta');
    const before = body.all().length;
    download.click();
    const a = body.children[body.children.length - 1]!;
    assert.equal(body.all().length, before + 1);
    assert.deepEqual([a.download, a.clicks, blobs[blobs.length - 1]!.parts[0], blobs[blobs.length - 1]!.type],
        ['legendmod-settings.json', 1, output.value, 'application/json']);
    timers.splice(0).forEach(f => f());
    assert.ok(a.removed && revoked.includes(a.href), 'the link is removed and its address revoked');
    convertSample('sampleLm'); download.click();
    assert.equal(body.children[body.children.length - 1]!.download, 'delta-settings.json');
});
ui('Copy reports success only when the copy happened', async () => {
    convertSample('sampleDelta');
    let copied = '';
    nav.clipboard = { writeText: (t: string): Promise<void> => { copied = t; return Promise.resolve(); } };
    copyBtn.click(); await flush();
    assert.equal(copied, output.value); assert.match(status.textContent, /^Copied/);
    nav.clipboard = { writeText: (): Promise<void> => Promise.reject(new Error('denied')) };
    execResult = false; copyBtn.click(); await flush();
    assert.match(status.textContent, /Copying failed/); assert.match(status.className, /error/);
    execResult = true; copyBtn.click(); await flush();
    assert.match(status.textContent, /^Copied/);
    delete nav.clipboard; execResult = false; copyBtn.click();
    assert.match(status.textContent, /Copying failed/);
    execResult = true; copyBtn.click();
    assert.match(status.textContent, /^Copied/);
});
ui('CV-R10: a late clipboard answer after Clear or a newer conversion of the same text changes no status', async () => {
    let resolve: () => void = () => { }, reject: (e: Error) => void = () => { };
    nav.clipboard = { writeText: (): Promise<void> => new Promise<void>((res, rej) => { resolve = res; reject = rej; }) };
    convertSample('sampleDelta');
    copyBtn.click();
    byId['clear']!.click();
    resolve(); await flush();
    assert.equal(status.textContent, ''); assertCleared('late copy after Clear');
    convertSample('sampleDelta');
    copyBtn.click();
    convertSample('sampleDelta');
    const after = status.textContent;
    resolve(); await flush();
    assert.equal(status.textContent, after, 'a newer conversion of identical text is not reported as copied');
    copyBtn.click();
    byId['clear']!.click();
    execResult = false; reject(new Error('denied')); await flush();
    assert.equal(status.textContent, '', 'a late failure after Clear reports nothing either');
    convertSample('sampleDelta'); copyBtn.click(); resolve(); await flush();
    assert.match(status.textContent, /^Copied/, 'the current copy still reports');
    delete nav.clipboard;
});
ui('the report is text only: markup in a key name stays text', () => {
    byId['clear']!.click();
    input.value = JSON.stringify({ version: 1, settings: { showMass: true, '<img src=x onerror=alert(1)>': 1 } }); input.fire('input');
    byId['convert']!.click();
    assert.match(byId['reportBody']!.textContent, /<img src=x onerror=alert\(1\)>/);
    assert.doesNotMatch(coreSrc + uiSrc, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
});
ui('the converter makes no network request and loads nothing from elsewhere (only the shared analytics beacon loader, #260 WA-01)', () => {
    assert.doesNotMatch(coreSrc + uiSrc, /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|\.src\s*=/);
    /* #260 WA-01 (owner-approved page list names this page): exactly one deferred same-origin beacon loader tag */
    const beacon = '<script src="/lib/lm-web-analytics.js" defer></script>';
    assert.equal(html.split(beacon).length, 2, 'the analytics beacon loader is there once, deferred');
    assert.doesNotMatch(html.replace(beacon, ''), /<script\b[^>]*\bsrc=|<link\b[^>]*\bhref=|<iframe|@import|url\(\s*['"]?https?:/i);
});

async function main(): Promise<void> {
    const failed: string[] = [];
    const count = { conversion: 0, UI: 0 };
    for (const c of checks) {
        try {
            await c.fn();
            count[c.kind]++;
        } catch (e) {
            failed.push(c.kind + ': ' + c.name + '\n    ' + String(e instanceof Error ? e.message : e).split('\n').join('\n    '));
        }
    }
    if (failed.length) {
        console.error('converter: ' + failed.length + ' check(s) failed:\n  ' + failed.join('\n  '));
        process.exitCode = 1;
        return;
    }
    console.log('converter: ' + count.conversion + ' conversion checks and ' + count.UI + ' UI checks passed (' + PAGE + ')');
}
void main().catch(e => { console.error(e); process.exitCode = 1; });
