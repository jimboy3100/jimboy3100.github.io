/* Focused deterministic checks for the public knowledge assistant. */
'use strict';
import assert = require('node:assert/strict');
import fs = require('node:fs');
import path = require('node:path');
import vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
interface DocFact {
    key?: string;
    default?: unknown;
    id?: string;
    kind?: string;
    values?: Array<{ label: string; value: unknown }>;
    [k: string]: unknown;
}
interface KnowledgeDoc {
    source: string;
    title: string;
    body: string;
    input?: string;
    updated?: string;
    factOnly?: boolean;
    fact?: DocFact;
}
interface KnowledgeAnswer {
    intro?: string;
    kind?: string;
    docs: KnowledgeDoc[];
    choices: Array<{ query: string; label?: string }>;
    actions: Array<{ url: string }>;
    evidence: unknown[];
    groups: Array<{ intro?: string; docs: KnowledgeDoc[]; choices: Array<{ query: string }>; actions: Array<{ url: string }> }>;
}
interface KnowledgeIndex {
    facts: Map<string, unknown[]>;
    docs: KnowledgeDoc[];
}
const ka = require('../../lib/lm-knowledge-assistant.js') as {
    collect(data: unknown, p: string): KnowledgeDoc[];
    collectText(text: string): KnowledgeDoc[];
    createIndex(docs: KnowledgeDoc[]): KnowledgeIndex;
    search(ix: KnowledgeIndex, q: string, ctx?: string): KnowledgeDoc[];
    planAnswer(ix: KnowledgeIndex, q: string, ctx?: string): KnowledgeAnswer;
    guideGroups: Array<{ items: Array<{ query: string }> }>;
};
const { collect, collectText, createIndex, search, planAnswer, guideGroups } = ka;

const read = (p: string): string => fs.readFileSync(path.join(root, p), 'utf8');
const paths = (JSON.parse(read('knowledge/api.json')) as { resources: Array<{ url: string }> }).resources
    .map(r => new URL(r.url).pathname)
    .filter(p => /\.json(?:ld)?$/.test(p));
const documents = paths.flatMap(p => collect(JSON.parse(read(p.slice(1))), p));
for (const p of paths) assert(documents.some(d => d.source === p), p + ' missing');
const settings = (JSON.parse(read('knowledge/settings.json')) as {
    categories: Array<{ settings?: string[] }>;
    schemaFacts: Record<string, { default: unknown }>;
    presetFacts: Record<string, { label: string; values: Array<{ label: string; value: unknown }> }>;
});
for (const c of settings.categories) for (const setting of c.settings || []) assert(documents.some(d => d.source === '/knowledge/settings.json' && d.title === setting), 'missing setting: ' + setting);
const ix = createIndex(documents.concat(collectText(read('llms-full.txt'))));
// Verify generated facts against the canonical declarations, then exercise every exact key.
require('node:child_process').execFileSync(process.execPath, [path.join(root, 'developers/website/build-setting-knowledge.cjs'), '--check'], { stdio: 'pipe' });
const schema = settings.schemaFacts;
assert.equal(ix.facts.get('schema')!.length, Object.keys(schema).length);
assert(!ix.docs.some(d => d.factOnly), 'Typed settings must not crowd free-text search');
for (const [key, fact] of Object.entries(schema)) {
    const a = planAnswer(ix, 'What is the default value of ' + key + '?');
    assert.equal(a.intro, 'ShippedSetting', key);
    assert.equal(a.docs[0].fact!.key, key);
    assert.equal(a.docs[0].fact!.default, fact.default);
}
const range = planAnswer(ix, 'What is the valid range of Maximum Multibox players?');
assert.match(range.docs[0].body, /Valid range: 2 to 6 \(step 1\)/);
assert.match(planAnswer(ix, 'What is the default value of fpsLimit?').docs[0].body, /Valid range: 0 to 240 \(step 10\)/);
assert.match(planAnswer(ix, 'What are the valid values of inactive players?').docs[0].body, /Valid values: target, move, stay/);
assert.match(planAnswer(ix, 'Is High DPI on by default?').docs[0].body, /On \(true\)/);
assert.match(planAnswer(ix, 'Is auto zoom enabled by default?').docs[0].body, /Off \(false\)/);
assert.equal(planAnswer(ix, 'Compare High DPI and Anti-aliasing').docs.length, 2);
assert.equal(planAnswer(ix, 'What is my current FPS limit?').intro, 'LiveSettingUnavailable');
assert.equal(planAnswer(ix, 'What is the default of nonexistentSetting?').docs.length, 0);
assert(!Object.hasOwn(schema, 'FacebookIDs'));
assert(!Object.hasOwn(schema, '_hiDpiOn'));
assert.equal(guideGroups.length, 9);
assert.equal(guideGroups.reduce((n, g) => n + g.items.length, 0), 70);
for (const g of guideGroups) for (const item of g.items) {
    const a = planAnswer(ix, item.query);
    assert(a.docs.length || a.choices?.length, item.query + ' has no answer or choices');
}
assert.equal(planAnswer(ix, 'Does multibox work in Expanding Land?').intro, 'MatrixUnlisted');
assert.equal(planAnswer(ix, 'Does multibox work in Agar.io?').intro, 'MatrixListed');
assert.equal(planAnswer(ix, 'Can I use the extension on Firefox?').intro, 'ExtensionUnlisted');
assert.equal(planAnswer(ix, 'Can I use replays on Firefox?').intro, 'PlatformFeatureUnknown');
assert.equal(planAnswer(ix, 'Which games support gamepad?').docs[0].body, 'Agar.io\nExpanding Land');
assert.match(planAnswer(ix, 'Which browsers support the extension?').docs[0].body, /Chrome, Edge, Opera, Brave/);
assert.equal(planAnswer(ix, 'What key switches players?').docs[0].input, 'Tab');
assert.equal(planAnswer(ix, 'What is my FPS?').intro, 'LiveUnavailable');
assert.equal(planAnswer(ix, 'What is the ping of the server now?').intro, 'LiveUnavailable');
assert.match(planAnswer(ix, 'What is the default FPS cap?').docs[0].body, /default 0/);
assert.match(read('LMexpress/engine/core/settings/map-settings.js'), /\bfpsLimit:\s*0,/);
assert.match(read('LMexpress/engine/core/settings/map-settings.js'), /\bfpsLimit:\s*\{[^}]*range:\s*\[0,\s*240,\s*10\]/);
assert.match(planAnswer(ix, 'How do I add custom skins?').docs[0].body, /Apply custom image URLs/i);
assert.equal(planAnswer(ix, 'Compare Battery Saver and Competitive').docs.length, 2);
assert.equal(planAnswer(ix, 'Where is autoZoom?').intro, 'SettingLocation');
assert.match(planAnswer(ix, 'What does multiboxAmount do?').docs[0].body, /opens nothing by itself/);
assert.equal(planAnswer(ix, 'How are you?').intro, 'SocialReply');
for (const q of ['How can I play?', 'I want to play', 'How to start']) assert.equal(planAnswer(ix, q).intro, 'PlayClarify');
for (const q of ['I cant install Legend Mod', 'My game is not loading', 'Agar.io wont load']) assert.equal(planAnswer(ix, q).intro, 'LaunchClarify');
assert.equal(planAnswer(ix, 'How do I play without installation?').actions[0].url, 'https://www.legendmod.ml/play.html');
assert.equal(planAnswer(ix, 'How do I play official Agar.io?').actions[1].url, 'https://agar.io/');
assert.equal(planAnswer(ix, 'How do I play official Agar.io?').evidence.length, 2);
assert(!ix.docs.some(d => d.source.endsWith('.jsonld') && /^position:/.test(d.body)));
for (const [q, intro] of [['Multibox not working', 'MultiboxTroublePrompt'], ['Full Map not working', 'FullMapTroublePrompt'], ['I cannot add another player', 'MultiboxTroublePrompt'], ['My Full Map keeps disappearing', 'FullMapTroublePrompt']]) {
    const a = planAnswer(ix, q); assert.equal(a.intro, intro); assert.equal(a.choices.length, 4);
    for (const c of a.choices) { const b = planAnswer(ix, c.query); assert(b.docs.length || b.actions?.length, c.query); }
}
assert.equal(planAnswer(ix, 'Userscript permission troubleshooting').intro, 'InstallPermissionAnswer');
assert.equal(planAnswer(ix, 'Installed mod not appearing').actions[0].url, '/#lm-install');
assert.equal(planAnswer(ix, 'Multibox cannot add player').intro, 'MultiboxCapacityAnswer');
assert.equal(planAnswer(ix, 'Full map disappears').intro, 'FullMapPopulationAnswer');
assert.equal(planAnswer(ix, 'Full map button missing').intro, 'FullMapButtonAnswer');
assert.equal(planAnswer(ix, 'How many?', 'How do I multibox?').docs[0].title, 'Maximum Multibox players (2-6)');
assert.equal(planAnswer(ix, 'How do I switch?', 'How do I multibox?').docs[0].input, 'Tab');
assert.equal(planAnswer(ix, 'What about Expanding Land?', 'Multibox controls').intro, 'MatrixUnlisted');
assert.equal(planAnswer(ix, 'Is it free?', 'Full Map (Premium)').intro, 'PremiumRequired');
assert.equal(planAnswer(ix, 'What about Teams?', 'Full Map (Premium)').intro, 'ModeRestriction');
assert.equal(planAnswer(ix, 'How do I play without installation? What does E do?').groups[0].actions[0].url, 'https://www.legendmod.ml/play.html');
const productionPresets = settings.presetFacts;
assert.equal(ix.facts.get('presetValues')!.length, 8);
assert.equal(ix.facts.get('behavior')!.length, 5);
for (const [id, p] of Object.entries(productionPresets)) {
    const a = planAnswer(ix, 'What settings does the ' + p.label + ' preset change?');
    assert.equal(a.intro, 'PresetExact', id);
    assert.deepEqual(a.docs[0].fact!.values, p.values);
    for (const v of p.values) assert(a.docs[0].body.includes(v.label + ': ' + (typeof v.value === 'boolean' ? (v.value ? 'On' : 'Off') : String(v.value))));
}
for (const [q, key] of [
    ['Does anti-aliasing require a reload?', 'glAntialias'],
    ['Do I need to reload after switching PixiJS?', 'renderBackend'],
    ['Does high DPI require restart?', 'highDPI'],
    ['What does high DPI do?', 'highDPI'],
    ['Why is multibox distance not showing?', 'mbOffscreenDistance'],
    ['Does mbOffscreenDistance depend on mbOffscreenArrows?', 'mbOffscreenDistance'],
    ['How do middleMultiView and middleMultiViewWhenClose interact?', 'middleMultiView']
]) {
    const a = planAnswer(ix, q);
    assert.equal(a.docs[0].fact!.kind, 'behavior', q);
    assert.equal(a.docs[0].fact!.key, key, q);
}
assert.equal(planAnswer(ix, 'Does high DPI depend on multiboxAmount?').docs.length, 0);
assert.notEqual(planAnswer(ix, 'What does Teams do?').intro, 'PresetExact');
assert.match(read('LMexpress/engine/core/settings/render-backend-pref.js'), /return want && asked \? 'refused' : 'reload'/);
assert.doesNotMatch(read('LMexpress/engine/core/app/app-menu.js'), /case 'renderBackend':/);
assert.match(read('LMexpress/engine/core/settings/render-backend-pref.js'), /function renderBackendApplied\([\s\S]{0,600}_lmPixiSettingChanged[\s\S]{0,200}_lmHooks\.on\('settingApplied', renderBackendApplied\)/);
assert.match(read('LMexpress/engine/core/render/render-scene-gate.js'), /defaultmapsettings\.highDPI \|\|\s*window\.LM_IS_MOBILE/);
assert.match(read('LMexpress/modules/hudhelpers.js'), /if \(!s\.mbOffscreenArrows \|\| !LM\.multiBoxPlayerExists/);
assert.match(read('LMexpress/engine/core/render/render-frame.js'), /defaultmapsettings\.middleMultiView \? 2 : defaultmapsettings\.middleMultiViewWhenClose \? 1 : 0/);
const setup = planAnswer(ix, 'Help me choose my settings');
assert.equal(setup.intro, 'SetupGoal');
assert.equal(setup.choices.length, 6);
const device = planAnswer(ix, setup.choices[0].query);
assert.equal(device.intro, 'SetupDevice');
assert.equal(device.choices.length, 4);
const setupExpected = [['I play on a desktop or laptop', 'battery'], ['I play on a phone or tablet', 'battery'], ['FPS drops with multiple players or Full Map', 'battery'], ['I want longer battery life', 'battery'], ['I want competitive indicators', 'competitive'], ['I mainly play Multibox', 'multibox'], ['I want a cleaner HUD', 'cleanHud'], ['I want fewer moving effects', 'reducedMotion']];
for (const [q, id] of setupExpected) {
    const a = planAnswer(ix, q);
    assert.equal(a.kind, 'composition', q);
    assert.equal(a.docs[0].fact!.id, id, q);
    assert.deepEqual(a.docs[0].fact!.values, productionPresets[id].values);
    assert.equal(a.choices.length, 2);
}
assert.equal(planAnswer(ix, device.choices[3].query).intro, 'PingGuide');
assert.equal(planAnswer(ix, 'How do I measure FPS and ping?').intro, 'SetupMeasureAnswer');
assert.equal(planAnswer(ix, 'How do I measure FPS and ping?').docs.length, 2);
const noPreset = createIndex(documents.filter(d => d.fact?.kind !== 'presetValues').concat(collectText(read('llms-full.txt'))));
assert.equal(planAnswer(noPreset, 'I want longer battery life').intro, 'SetupDataMissing');
assert.equal(planAnswer(noPreset, 'I want longer battery life').docs.length, 0);
assert.equal(planAnswer(ix, 'Choose another configuration goal').intro, 'SetupGoal');
require('node:child_process').execFileSync(process.execPath, [path.join(root, 'developers/website/build-hotkey-knowledge.cjs'), '--check'], { stdio: 'pipe' });
const exportedHotkeys = (JSON.parse(read('knowledge/controls.json')) as { legendModHotkeys: Record<string, { key: string }> }).legendModHotkeys;
assert.equal(ix.facts.get('hotkey')!.length, 99);
assert.equal(Object.values(exportedHotkeys).filter(f => !f.key).length, 22);
for (const [id, f] of Object.entries(exportedHotkeys)) {
    const a = planAnswer(ix, 'What is the hotkey for ' + id + '?');
    assert.equal(a.intro, 'HotkeyDefaults', id);
    assert.equal(a.docs[0].fact!.id, id, id);
    assert.equal(a.docs[0].fact!.key, f.key, id);
    assert.match(a.docs[0].body, f.key ? /Default key: / : /No key assigned by default/);
}
assert.equal(planAnswer(ix, 'What does 0 do?').docs[0].fact!.id, 'hk-comm0');
assert.equal(planAnswer(ix, 'What does = do?').docs[0].fact!.id, 'hk-voiceChat');
assert.equal(planAnswer(ix, 'What does mouse wheel do?').docs[0].fact!.id, 'hk-comm10');
assert.equal(planAnswer(ix, 'What does mouse wheel do?').docs[1].input, 'Mouse scroll');
assert.equal(planAnswer(ix, 'What does E do in Expanding Land?').intro, 'HotkeyScopeUnknown');
assert.equal(planAnswer(ix, 'What is my current key for split?').intro, 'HotkeySavedUnknown');
assert.equal(planAnswer(ix, 'What is the hotkey for unknown widget?').intro, 'HotkeyNotFound');
assert.equal(planAnswer(ix, 'Does line split have a hotkey?').docs[0].fact!.key, '');
assert.equal(planAnswer(ix, 'What is its default hotkey?', 'Line split').docs[0].fact!.key, '');
const scenarios: Array<[string, RegExp]> = [
    ['How do I install Legend Mod?', /install/i],
    ['How do I use multibox?', /multibox/i],
    ['How many players can I use in multibox?', /multibox/i],
    ['Full Map', /full map/i],
    ['auto zoom', /auto\s*zoom/i],
    ['gamepad', /gamepad/i],
    ['How do I use custom skins?', /skin/i],
    ['What are the default controls?', /default controls/i],
    ['What is Expanding Land?', /^Expanding Land$/i],
    ['What is Legend Mod?', /Legend Mod/i],
    ['What is the Danger Zone?', /danger zone/i],
    ['What is the Theme Workshop?', /theme workshop/i],
    ['Replay Studio', /replay/i],
    ['Dying Light', /dying light/i],
    ['How does mass decay work in Expanding Land?', /mass decay|decay/i],
    ['coordinate scrambling', /coordinate scrambling/i],
    ['How do I export or import settings?', /export|import/i],
    ['Battery Saver', /battery saver/i]
];
for (const [q, expected] of scenarios) {
    const results = search(ix, q);
    assert(results.length > 0, q + ' no answer');
    assert(expected.test(results[0].title), q + ' wrong top result: ' + results[0].title);
    assert(results.every(d => d.source && d.body), q + ' missing provenance');
}
assert.deepEqual(search(ix, 'zzzz gibberish xxx'), []);
assert.deepEqual(search(ix, 'how can I make pizza'), []);

assert.deepEqual(search(ix, 'Can I bake pizza in Legend Mod?'), []);
assert.deepEqual(search(ix, 'How do I reset my password?'), []);
assert.deepEqual(search(ix, 'What is the version?'), []);
assert.deepEqual(search(ix, 'Does it work on mobile?', 'How do I multibox?'), []);
assert.match(search(ix, 'multibx')[0].title, /multibox/i);
assert.match(search(ix, 'sknis')[0].title, /skin/i);
assert.match(search(ix, 'How many players?', 'How do I multibox?')[0].title, /multibox/i);
assert.match(search(ix, 'How many?', 'How do I multibox?')[0].title, /multibox/i);
assert.match(search(ix, 'Can I play with six players?')[0].title, /multibox/i);
assert.match(search(ix, 'How many players in Expanding Land?')[0].title, /maximum player count/i);
assert.match(search(ix, 'How to change skin?')[0].title, /custom skins/i);
assert.match(search(ix, 'Why is my game lagging?')[0].title, /battery saver|rendering|performance/i);
assert.match(search(ix, 'How do I improve FPS?')[0].title, /battery saver|rendering|performance/i);
const fullMap = search(ix, 'How to enable Full Map?')[0];
assert.match(fullMap.title, /^Full Map/i);
assert.match(fullMap.body, /eye button.*targeting panel/i);
const e = search(ix, 'What does E do?')[0];
assert.equal(e.title, 'Macro feed (hold)');
assert.match(e.body, /eject mass/i);
assert.equal(search(ix, 'Ctrl+E key')[0].title, 'Permanent macro feed');
assert.equal(search(ix, 'Tab key')[0].title, 'Multibox switch');
assert.equal(e.updated, '2026-12-02');
assert.equal(new Set(search(ix, 'Full Map').map(d => d.title)).size, search(ix, 'Full Map').length);
assert(ix.docs.length > 850, 'Named documentation sections missing');
const hotkeys = read('LMexpress/engine/hotkeysCommand.js');
assert(/'hk-macroFeed'\s*:\s*\{[\s\S]{0,180}defaultKey:\s*'E'[\s\S]{0,180}application\.macroFeed\(!0\)/.test(hotkeys), 'Default E behavior changed; update controls knowledge');

const combined = planAnswer(ix, 'Can I play Multibox with four players, keep Full Map enabled and use my gamepad to switch players?');
assert.equal(combined.intro, 'CombinedThree');
assert.equal(combined.docs.length, 3);
assert(combined.docs.some(d => /LB=multibox/i.test(d.body)));
assert(combined.docs.some(d => /Multibox works with Full Map on or off/i.test(d.body)));
assert.equal(planAnswer(ix, 'Can I use Multibox with Full Map in Teams?').intro, 'ModeRestriction');
assert.equal(planAnswer(ix, 'Can I use Multibox with Full Map in Battle Royale?').intro, 'ModeRestriction');
assert.equal(planAnswer(ix, 'Can I use Multibox with 8 players and Full Map?').intro, 'PlayerLimit');
assert.equal(planAnswer(ix, 'Can I use Multibox with 0 players and Full Map?').intro, 'PlayerLimit');
assert.equal(planAnswer(ix, 'Can I use Multibox and gamepad on Agar.io?').intro, 'SeparateFacts');
assert.equal(planAnswer(ix, 'Can I use Full Map with controller?').intro, 'SeparateFacts');
assert.notEqual(planAnswer(ix, 'Can I use Full Map and Multibox to cook pizza?').kind, 'composition');
assert.notEqual(planAnswer(ix, 'Can I use Full Map and Multibox to repair my refrigerator?').kind, 'composition');
assert.notEqual(planAnswer(createIndex(ix.docs.filter(d => d.title !== 'Full Map (Premium)')), 'Can I use Multibox and Full Map together?').kind, 'composition');
const lag = planAnswer(ix, 'Why is my game lagging?');
assert.equal(lag.kind, 'diagnostic');
assert.deepEqual(lag.choices.map(c => c.label), ['LowFps', 'HighPing', 'BothLag']);
assert.equal(planAnswer(ix, 'High ping troubleshooting').intro, 'PingGuide');
assert.equal(planAnswer(ix, 'FPS and ping troubleshooting').intro, 'BothGuide');
const parts = planAnswer(ix, 'How do I install Legend Mod? What does E do?');
assert.equal(parts.kind, 'parts');
assert.equal(parts.groups.length, 2);
assert.equal(parts.groups[1].docs[0].title, 'Macro feed (hold)');
assert.equal(planAnswer(ix, 'What is Multibox? How do I bake pizza?').groups[1].docs.length, 0);
assert.equal(planAnswer(ix, 'What is Multibox and how do I install Legend Mod?').groups.length, 2);
assert.equal(planAnswer(ix, 'What is Full Map? What is Multibox?').kind, 'parts');
assert(read('lib/lm-knowledge-assistant.js').includes("'fa fa-robot'"));
assert(read('css/website/public-icons.css').includes('.lm-public-home .fa-robot{'));

const versionPrompt = planAnswer(ix, 'What is the latest version?');
assert.equal(versionPrompt.kind, 'diagnostic');
assert.deepEqual(versionPrompt.choices.map(c => c.label), ['VersionMod', 'VersionExtension', 'VersionGame']);
const extensionVersion = planAnswer(ix, 'What is the current Legend Express version?');
assert.equal(extensionVersion.intro, 'DocumentedVersion');
const ext = JSON.parse(read('knowledge/extension.json')) as { version: string; publishedChromeVersion: string };
assert(extensionVersion.docs[0].body.includes(ext.version));
assert(extensionVersion.docs[0].body.includes(ext.publishedChromeVersion));
assert(extensionVersion.docs[0].body.includes('Published Chrome Web Store version'));
assert.equal(planAnswer(ix, 'Legend Mod documented version').docs[0].source, '/llms-full.txt');
assert.equal(planAnswer(ix, 'Expanding Land documented version').docs[0].source, '/knowledge/game.json');
assert.equal(planAnswer(ix, 'Can I use Full Map on Teams?').intro, 'ModeRestriction');
assert.equal(planAnswer(ix, 'ping is high').intro, 'PingGuide');
assert.equal(planAnswer(ix, 'network lag').intro, 'PingGuide');
const versionParts = planAnswer(ix, 'How do I install Legend Mod? What is the current version?');
assert.equal(versionParts.groups[1].intro, 'VersionClarify');
assert.equal(versionParts.groups[1].docs.length, 0);
assert.equal(versionParts.groups[1].choices.length, 3);

const html = read('index.html');
assert.equal((html.match(/src="\/lib\/lm-knowledge-assistant\.js(?:\?v=[^"]+)?" /g) || []).length, 1);
assert(html.includes('/css/website/knowledge-assistant.css'));

// Execute the actual classic-script UI against a small deterministic DOM contract.
async function uiContract(fetchOverride?: (url: string) => Promise<unknown>, opts: { coarse?: boolean } = {}) {
    class UiNode {
        tagName: string;
        nodes: UiNode[] = [];
        attrs: Record<string, string> = {};
        handlers: Record<string, (ev: unknown) => Promise<unknown> | unknown> = {};
        _text: string;
        className = '';
        hidden = false;
        scrollTop = 0;
        scrollHeight = 100;
        id?: string;
        value?: string;
        href?: string;
        open?: boolean;
        parent: UiNode | null = null;
        classList = { toggle: () => { } };
        constructor(tag = 'div', text = '') {
            this.tagName = tag.toUpperCase();
            this._text = text;
        }
        get children(): UiNode[] { return this.nodes.filter(n => n instanceof UiNode); }
        get firstElementChild(): UiNode | null { return this.children[0] || null; }
        get textContent(): string { return this._text + this.nodes.map(n => n.textContent).join(''); }
        set textContent(value: string) { this._text = String(value); this.nodes = []; }
        append(...nodes: UiNode[]) { for (const n of nodes) { n.parent = this; this.nodes.push(n); } }
        replaceChildren(...nodes: UiNode[]) { for (const n of this.nodes) n.parent = null; this.nodes = []; this._text = ''; this.append(...nodes); }
        remove() { if (this.parent) this.parent.nodes = this.parent.nodes.filter(n => n !== this); this.parent = null; }
        setAttribute(k: string, v: string) { this.attrs[k] = String(v); }
        removeAttribute(k: string) { delete this.attrs[k]; }
        getAttribute(k: string): string | null { return this.attrs[k] ?? null; }
        addEventListener(type: string, fn: (ev: unknown) => Promise<unknown> | unknown) { this.handlers[type] = fn; }
        focus() { doc.activeElement = this; }
        getBoundingClientRect() { return { top: 20 }; }
        querySelectorAll() { return []; }
        querySelector() { return null; }
        async fire(type: string, event: Record<string, unknown> = {}) { return this.handlers[type]?.({ preventDefault() { }, stopPropagation() { }, ...event }); }
    }
    const body = new UiNode('body');
    const all = (rootNode: UiNode, match: (n: UiNode) => boolean): UiNode[] => [...(match(rootNode) ? [rootNode] : []), ...rootNode.children.flatMap(n => all(n, match))];
    const byClass = (c: string, rootNode: UiNode = body) => all(rootNode, n => n.className.split(' ').includes(c));
    const one = (c: string) => byClass(c)[0];
    const doc = { body, activeElement: null as UiNode | null, createElement: (t: string) => new UiNode(t), createTextNode: (t: string) => new UiNode('#text', t), getElementById: (id: string) => all(body, n => n.id === id)[0] || null, querySelectorAll: () => [] };
    const labels = JSON.parse(read('developers/i18n/src/site-index.json')) as Record<string, { en: string }>;
    let copied = '', languageChange: () => void = () => { }, fetches = 0;
    const win: {
        matchMedia(q: unknown): { matches: boolean };
        lmT(key: string): string;
        LMi18n: { ready(f: () => void): void; onChange(f: () => void): void };
        LMPublicTheme: { subscribe(f: (dark: boolean) => void): void };
        top?: unknown; self?: unknown;
    } = { matchMedia: q => ({ matches: !!(opts.coarse && String(q).includes('coarse')) }), lmT: key => labels[key]?.en || key, LMi18n: { ready: f => f(), onChange: f => { languageChange = f; } }, LMPublicTheme: { subscribe: f => f(false) } };
    win.top = win.self = win;
    const defaultFetch = async (p: string) => { fetches++; const data = read(p.slice(1)); return { ok: true, json: async () => JSON.parse(data) as unknown, text: async () => data }; };
    vm.runInNewContext(read('lib/lm-knowledge-assistant.js'), { window: win, document: doc, navigator: { clipboard: { writeText: async (text: string) => { copied = text; } } }, location: { origin: 'https://www.legendmod.ml' }, URL, AbortSignal, fetch: fetchOverride || defaultFetch });
    const launch = one('lm-help-launch'), panel = one('lm-help-panel'), form = one('lm-help-form'), input = all(form, n => n.tagName === 'INPUT')[0], log = one('lm-help-log');
    if (fetchOverride) {
        await launch.fire('click');
        await one('lm-help-suggestions').children[1].fire('click');
        const starter = one('lm-help-suggestions').children[1];
        starter.focus();
        const req = starter.fire('click');
        assert.equal(panel.getAttribute('data-conversation'), 'true');
        assert(one('lm-help-suggestion-bar').hidden, 'Pending first retrieval hides starter bar synchronously');
        assert.equal(doc.activeElement, opts.coarse ? one('lm-help-reset') : input, 'Coarse pointer moves focus to New Chat instead of opening mobile keyboard');
        await one('lm-help-close').fire('click');
        await launch.fire('click');
        assert(one('lm-help-suggestion-bar').hidden, 'Close/reopen while pending preserves hidden starter bar');
        await req;
        assert(one('lm-help-suggestion-bar').hidden, 'Settled HTTP 503 failure keeps starter bar hidden');
        return;
    }
    assert(panel.hidden);
    assert.equal(launch.getAttribute('aria-expanded'), 'false');
    assert.equal(launch.children[0].className, 'fa fa-robot');
    await launch.fire('click'); assert(!panel.hidden); assert.equal(fetches, 0, 'Opening must not fetch knowledge');
    assert.equal(byClass('lm-help-sub').length, 0);
    assert.equal(byClass('lm-help-footer').length, 0);
    assert.equal(byClass('lm-help-suggestion-title').length, 0);
    assert.equal(one('lm-help-suggestions').children.length, 9);
    assert.equal(one('lm-help-reset').getAttribute('aria-label'), labels['site.index.assistantNewChat'].en);
    assert.equal(one('lm-help-send').children[0].className, 'fa fa-arrow-right');
    assert.equal(one('lm-help-browse').href, '/knowledge/');
    const submit = async (q: string) => { input.value = q; await form.fire('submit'); };
    assert.equal(panel.tagName, 'DIV', 'Avoid the global page section padding');
    assert.equal(panel.getAttribute('data-conversation'), 'false');
    assert(!one('lm-help-suggestion-bar').hidden);
    await one('lm-help-guide-toggle').fire('click'); assert(one('lm-help-suggestions').hidden);
    await one('lm-help-guide-toggle').fire('click'); assert(!one('lm-help-suggestions').hidden);
    await submit('   ');
    assert.equal(panel.getAttribute('data-conversation'), 'false', 'Blank submission keeps starters visible');
    assert(!one('lm-help-suggestion-bar').hidden);
    await submit('How are you?');
    assert(log.textContent.includes(labels['site.index.assistantSocialReply'].en));
    assert.equal(fetches, 0, 'Social reply does not need knowledge');
    assert.equal(panel.getAttribute('data-conversation'), 'true');
    assert(one('lm-help-suggestion-bar').hidden, 'Greeting hides starter bar');
    await submit('How can I play?');
    assert.equal(byClass('lm-help-diagnostic')[0].children.length, 3);
    assert.equal(fetches, 0, 'Play clarification does not need knowledge');
    assert(one('lm-help-suggestion-bar').hidden);
    await submit('I cant install Legend Mod');
    assert.equal(byClass('lm-help-diagnostic')[0].children.length, 4);
    assert.equal(fetches, 0);
    await one('lm-help-reset').fire('click');
    assert.equal(panel.getAttribute('data-conversation'), 'false');
    assert(!one('lm-help-suggestion-bar').hidden, 'New Chat restores starter bar');
    assert.equal(doc.activeElement, one('lm-help-guide-toggle'));
    assert.equal(one('lm-help-suggestions').children.length, 9);
    await submit('Help me choose my settings');
    assert.equal(byClass('lm-help-diagnostic')[0].children.length, 6);
    await byClass('lm-help-diagnostic')[0].children[0].fire('click');
    assert.equal(byClass('lm-help-diagnostic')[0].children.length, 4);
    assert.equal(fetches, 0, 'Configuration choices do not fetch until a recommendation is requested');
    await one('lm-help-reset').fire('click');
    const oldChoice = one('lm-help-suggestions').children[0];
    await one('lm-help-suggestions').children[1].fire('click');
    assert.equal(one('lm-help-suggestions').children.length, 11);
    assert.equal(fetches, 0, 'Topic navigation must not download knowledge');
    await oldChoice.fire('click'); assert.equal(one('lm-help-suggestions').children.length, 11, 'Detached choice must not act');
    const starterBtn = one('lm-help-suggestions').children[3];
    starterBtn.focus();
    await starterBtn.fire('click');
    assert(log.textContent.includes('Multibox switch'));
    assert.equal(panel.getAttribute('data-conversation'), 'true');
    assert(one('lm-help-suggestion-bar').hidden, 'Starter question hides starter bar');
    assert.equal(one('lm-help-suggestions').children.length, 0, 'Hidden guide clears starter buttons');
    assert.equal(doc.activeElement, input, 'Keyboard focus moves off hidden starter button to input');
    await starterBtn.fire('click');
    assert.equal(panel.getAttribute('data-conversation'), 'true');
    await one('lm-help-guide-toggle').fire('click');
    assert(one('lm-help-suggestion-bar').hidden, 'Guide toggle cannot reopen starter bar during conversation');
    await submit('Help me choose my settings');
    await byClass('lm-help-diagnostic')[0].children[1].fire('click');
    assert(log.textContent.includes(labels['site.index.assistantSetupBatteryAdvice'].en));
    assert.equal(byClass('lm-help-diagnostic')[0].children.length, 2);
    await byClass('lm-help-diagnostic')[0].children[0].fire('click');
    assert(log.textContent.includes(labels['site.index.assistantSetupMeasureAnswer'].en));
    await byClass('lm-help-diagnostic')[0].children[0].fire('click');
    assert.equal(byClass('lm-help-diagnostic')[0].children.length, 6);
    await submit('Multibox not working');
    assert.equal(byClass('lm-help-diagnostic')[0].children.length, 4);
    await byClass('lm-help-diagnostic')[0].children[0].fire('click');
    assert(log.textContent.includes(labels['site.index.assistantMultiboxCapacityAnswer'].en));
    await submit('How many?'); assert(log.textContent.includes('Maximum Multibox players (2-6)'));
    await submit('How do I play without installation? What does E do?');
    assert(byClass('lm-help-action-links').some(n => n.children.some(a => a.href === 'https://www.legendmod.ml/play.html')));
    await submit('Why is my game lagging?');
    assert.equal(byClass('lm-help-diagnostic').length, 1);
    assert(one('lm-help-suggestion-bar').hidden, 'Diagnostics replace generic suggestions');
    const stale = byClass('lm-help-diagnostic')[0].children[0];
    await submit('high ping');
    assert.equal(byClass('lm-help-diagnostic').length, 0);
    assert(log.textContent.includes(labels['site.index.assistantPingGuide'].en));
    const messages = log.children.length; await stale.fire('click'); assert.equal(log.children.length, messages);
    const fetched = fetches;
    await submit('What is the latest version?');
    const options = byClass('lm-help-diagnostic')[0];
    await options.children[1].fire('click');
    assert(log.textContent.includes(ext.publishedChromeVersion));
    assert.equal(fetches, fetched, 'Successful knowledge resources should be cached');
    assert.equal(byClass('lm-help-diagnostic').length, 0);
    const copies = byClass('lm-help-copy');
    await copies[copies.length - 1].fire('click');
    assert(copied.includes(ext.publishedChromeVersion));
    await submit('How to enable Full Map?');
    assert(byClass('lm-help-more').length > 0, 'Long documents should expand');
    assert(byClass('lm-help-sources').length > 0);
    assert(byClass('lm-help-provenance').length > 0);
    assert(byClass('lm-help-alternatives').length > 0);
    assert(byClass('lm-help-alternatives').every(n => !n.open), 'Secondary answers collapsed by default');
    assert(byClass('lm-help-provenance').every(n => !n.open), 'Source details collapsed by default');
    assert(one('lm-help-suggestion-bar').hidden, 'Retrieval answer keeps starter bar hidden');
    assert.equal(one('lm-help-suggestions').children.length, 0);
    await submit('What is the latest version?');
    languageChange();
    assert.equal(byClass('lm-help-diagnostic').length, 0, 'Language changes invalidate old choice controls');
    assert(one('lm-help-suggestion-bar').hidden, 'Language change preserves hidden starter bar');
    await one('lm-help-reset').fire('click');
    assert.equal(log.children.length, 1);
    assert.equal(log.textContent, labels['site.index.assistantWelcome'].en);
    assert.equal(panel.getAttribute('data-conversation'), 'false');
    assert(!one('lm-help-suggestion-bar').hidden);
    assert.equal(one('lm-help-suggestions').children.length, 9);
    await one('lm-help-close').fire('click');
    assert(panel.hidden); assert.equal(launch.getAttribute('aria-expanded'), 'false');
    assert.equal(doc.activeElement, launch);
}
Promise.all([
    uiContract(),
    uiContract(async () => { await new Promise(r => setTimeout(r, 20)); return { ok: false, status: 503, json: async () => { }, text: async () => '' }; }, { coarse: true })
]).then(() => console.log('Knowledge assistant: ' + paths.length + ' JSON resources, ' + ix.docs.length + ' records; retrieval, reasoning, version, diagnostic and DOM interaction checks passed.')).catch((error: unknown) => { console.error(error); process.exitCode = 1; });
