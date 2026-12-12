/* Generate public setting facts from the shipped schema and canonical UI labels.
 * Run after changing gameplay defaults, rules or setting labels. */
'use strict';
import fs = require('node:fs');
import path = require('node:path');
import vm = require('node:vm');

interface SettingRule {
    owner: string;
    alias?: string;
    range?: ArrayLike<number>;
    choices?: unknown[];
}
interface SettingFact {
    label: string;
    owner: string;
    default: unknown;
    range?: number[];
    choices?: unknown[];
}
interface PresetSpec {
    en: string;
    set: Record<string, unknown>;
}
interface SettingsVmCtx extends vm.Context {
    LM_SETTINGS_DEFAULTS: Record<string, unknown>;
    LM_SETTINGS_SCHEMA: Record<string, SettingRule>;
    presets: Record<string, PresetSpec>;
}
interface LabelRow {
    en?: string;
}
interface SettingsKnowledgeDoc {
    schemaFacts?: Record<string, SettingFact>;
    presetFacts?: Record<string, { label: string; values: { key: string; label: string; value: unknown }[] }>;
    [k: string]: unknown;
}

const root = path.resolve(__dirname, '../..');
const read = (f: string): string => fs.readFileSync(path.join(root, f), 'utf8');
const src = read('LMexpress/engine/core/settings/map-settings.js');
const start = src.indexOf('var defaultmapsettings = {');
const schema = src.indexOf('var LM_SETTINGS_SCHEMA = Object.freeze({', start);
const end = src.indexOf('});', schema) + 3;
if (start < 0 || schema < 0 || end <= schema) throw Error('Settings declarations not found');
const ctx = Object.create(null) as SettingsVmCtx;
// Only evaluate the trusted local declaration block, never downloaded code.
vm.runInNewContext(src.slice(start, end), ctx, { timeout: 1000 });
const defaults = ctx.LM_SETTINGS_DEFAULTS, rules = ctx.LM_SETTINGS_SCHEMA;
const labels = JSON.parse(read('developers/i18n/src/settings.json')) as Record<string, LabelRow>;
const file = 'knowledge/settings.json', raw = read(file), data = JSON.parse(raw) as SettingsKnowledgeDoc;
const facts: Record<string, SettingFact> = {};
for (const [key, rule] of Object.entries(rules)) {
    const name = labels['settings.' + key]?.en, value = defaults[key];
    // Exclude internal/alias keys and arbitrary text values. Only publish labeled settings.
    if (!name || key.startsWith('_') || rule.alias || !(typeof value === 'boolean' || Number.isFinite(value) || rule.choices?.includes(value))) continue;
    const fact: SettingFact = { label: name, owner: rule.owner, default: value };
    if (rule.range) fact.range = Array.from(rule.range);
    if (rule.choices) fact.choices = Array.from(rule.choices);
    facts[key] = fact;
}
if (!facts['fpsLimit'] || !facts['multiboxAmount'] || !facts['mbInactive'] || Object.keys(facts).length < 100) throw Error('Incomplete settings extraction');
data.schemaFacts = facts;
// Reuse the production preset map, including the shared battery constant.
const battery = src.match(/var LM_PRESET_BATTERY = Object\.freeze\(\{[^\n]+\}\);/);
const menu = read('LMexpress/engine/core/app/app-menu-build.js'); /* setMenu: the starter setups */
const presetStart = menu.indexOf('var presets = {', menu.indexOf('The one list of starter setups'));
const presetEnd = menu.indexOf('application.lmPresets = presets;', presetStart);
if (!battery || presetStart < 0 || presetEnd <= presetStart) throw Error('Preset declarations not found');
vm.runInNewContext(battery[0] + '\n' + menu.slice(presetStart, presetEnd), ctx, { timeout: 1000 });
data.presetFacts = Object.fromEntries(Object.entries(ctx.presets).map(([id, p]) => {
    const values = Object.entries(p.set).map(([key, value]) => {
        if (!Object.hasOwn(rules, key) || !Object.hasOwn(defaults, key)) throw Error('Unknown preset setting: ' + key);
        return { key, label: labels['settings.' + key]?.en || key, value };
    });
    return [id, { label: p.en, values }];
}));
if (Object.keys(data.presetFacts).length !== 8) throw Error('Incomplete preset extraction');
const next = JSON.stringify(data, null, 2) + '\n';
if (process.argv.includes('--check')) {
    if (raw.replace(/\r\n/g, '\n') !== next) throw Error('Public setting facts are stale; run node developers/website/build-setting-knowledge.cjs');
} else fs.writeFileSync(path.join(root, file), raw.includes('\r\n') ? next.replace(/\n/g, '\r\n') : next);
console.log('Public setting facts: ' + Object.keys(facts).length + (process.argv.includes('--check') ? ' verified' : ' generated'));
