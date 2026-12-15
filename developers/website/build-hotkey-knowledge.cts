/* Export the declared Legend Mod keyboard defaults without executing handlers. */
'use strict';
import fs = require('node:fs');
import path = require('node:path');
import assert = require('node:assert/strict');

interface HotkeyFact {
    label: string;
    key: string;
    type: string;
    release: boolean;
}
interface LabelRow {
    en?: string;
}
interface ControlsDoc {
    legendModHotkeys?: Record<string, HotkeyFact>;
    [k: string]: unknown;
}

const root = path.resolve(__dirname, '../..');
const read = (f: string): string => fs.readFileSync(path.join(root, f), 'utf8');
const src = read('LMexpress/engine/hotkeysCommand.ts');
const runtime = read('LMexpress/engine/hotkeysCommand.js');
const labels = Object.assign(
    {},
    JSON.parse(read('developers/i18n/src/settings.json')) as Record<string, LabelRow>,
    JSON.parse(read('developers/i18n/src/game2.json')) as Record<string, LabelRow>
);
function extract(text: string): Record<string, HotkeyFact> {
    const starts = [...text.matchAll(/^\s*'(hk-[^']+)':\s*\{/gm)];
    const entries: [string, HotkeyFact][] = starts.map((m, i) => {
        const block = text.slice(m.index, starts[i + 1]?.index ?? text.length);
        const key = block.match(/defaultKey:\s*'([^']*)'/), type = block.match(/type:\s*'([^']+)'/);
        if (!key || !type) throw Error('Incomplete declaration ' + m[1]);
        const labelKey = block.match(/lmT\('([^']+)'\)/)?.[1];
        const cmd = block.match(/application\.sendCommand\((\d+)\)/);
        let label = labelKey ? labels[labelKey]?.en : undefined;
        if (cmd && type[1] === 'command') label = 'Chat command ' + cmd[1];
        if (/^hk-zoom[1-5]$/.test(m[1]!)) label = (label || '') + ' ' + m[1]!.slice(-1);
        if (!label) throw Error('Missing label ' + m[1]);
        return [m[1]!, { label, key: key[1]!, type: type[1]!, release: /\bkeyUp\s*\(\)/.test(block) }];
    });
    if (entries.length !== (text.match(/\bdefaultKey:/g) || []).length || entries.length < 90) throw Error('Incomplete hotkey export');
    return Object.fromEntries(entries);
}
const facts = extract(src);
assert.deepEqual(facts, extract(runtime), 'Source and shipped JavaScript bindings differ');
const file = 'knowledge/controls.json', raw = read(file), data = JSON.parse(raw) as ControlsDoc;
data.legendModHotkeys = facts;
const next = JSON.stringify(data, null, 2) + '\n';
if (process.argv.includes('--check')) {
    if (raw.replace(/\r\n/g, '\n') !== next) throw Error('Hotkey facts are stale');
} else fs.writeFileSync(path.join(root, file), raw.includes('\r\n') ? next.replace(/\n/g, '\r\n') : next);
console.log('Legend Mod hotkeys: ' + Object.keys(facts).length + ' (' + Object.values(facts).filter(f => !f.key).length + ' unassigned)');
