/* The runtime identity of the top-level node tests of developers/tests, shared by run.js --node and
 * developers/tools/verify.js. A test is named by its file name without the extension (`settings`,
 * `public-theme.test`); its runtime file is the generated `.js` or `.cjs` next to it. Classic `.js`
 * tests are found as before; a `.cjs` test must be an output of the native-typescript-tests generator
 * (fixtures/generated.json), and every such registered top-level output must be present. Two runtime
 * files with one identity are an error. Nothing is executed here. The tools (run, smoke, crlf) and the
 * retired aliases (features.json legacyTestAliases) are not tests of their own. */
'use strict';
import fs = require('node:fs');
import path = require('node:path');

const PREFIX = 'developers/tests/';
const RUNTIME = /\.(?:cjs|js)$/;
const NAME = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/;
const TOOLS = new Set(['run', 'smoke', 'crlf']);
export type AliasTable = Readonly<Record<string, readonly string[]>>;
export type TestEntries = ReadonlyMap<string, string>;

export function testId(name: string): string {
    const id = name.replace(/\.(?:[cm]?ts|tsx|cjs|js)$/, '');
    if (!NAME.test(id)) throw new Error('Invalid test name: ' + name);
    return id;
}
function generatorRecord(value: unknown): Record<string, unknown> {
    if (typeof value !== 'object' || value === null || Array.isArray(value))
        throw new Error('Invalid generator record');
    return value as Record<string, unknown>;
}
/* the top-level runtime outputs (.js, .cjs) of the native-typescript-tests generator */
export function registeredTestOutputs(fixture: unknown): string[] {
    const generators = generatorRecord(fixture)['generators'];
    if (!Array.isArray(generators)) throw new Error('Missing generators');
    const owners = generators.map(generatorRecord).filter(row => row['id'] === 'native-typescript-tests');
    const owner = owners[0];
    if (owners.length !== 1 || !owner) throw new Error('Expected one native-typescript-tests owner');
    const outputs = owner['outputs'];
    if (!Array.isArray(outputs) || !outputs.every((p: unknown) => typeof p === 'string'))
        throw new Error('Invalid native test outputs');
    const typed = outputs as string[];
    if (new Set(typed).size !== typed.length) throw new Error('Duplicate native test output');
    return typed.filter(p => p.startsWith(PREFIX) && !p.slice(PREFIX.length).includes('/') && RUNTIME.test(p))
        .map(p => p.slice(PREFIX.length));
}
/* test id -> runtime file name, in file name order */
export function discoverTestEntries(here: string, aliases: AliasTable): TestEntries {
    const fixture: unknown = JSON.parse(fs.readFileSync(path.join(here, 'fixtures', 'generated.json'), 'utf8'));
    const registered = registeredTestOutputs(fixture);
    const entries = new Map<string, string>();
    const excluded = (id: string): boolean => TOOLS.has(id) || Object.hasOwn(aliases, id);
    for (const name of registered) {
        const id = testId(name);
        if (excluded(id)) continue;
        if (!fs.existsSync(path.join(here, name))) throw new Error('Missing generated test: ' + name);
    }
    const owned = new Set(registered);
    for (const item of fs.readdirSync(here, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
        if (!RUNTIME.test(item.name)) continue;
        const id = testId(item.name);
        if (excluded(id)) continue;
        if (!item.isFile()) throw new Error('Test entry is not a regular file: ' + item.name);
        if (item.name.endsWith('.cjs') && !owned.has(item.name)) throw new Error('Unregistered CommonJS test: ' + item.name);
        if (entries.has(id)) throw new Error('Ambiguous test entry: ' + id);
        entries.set(id, item.name);
    }
    for (const name of registered) {
        const id = testId(name);
        if (!excluded(id) && entries.get(id) !== name) throw new Error('Generated test not discovered: ' + name);
    }
    return entries;
}
/* the runtime files of the requested tests (all when none), retired aliases resolved, deduplicated,
 * in discovery order; nodeOnly leaves the headless Chrome tests out */
export function selectTestEntries(entries: TestEntries, aliases: AliasTable,
    requested: readonly string[], chrome: ReadonlySet<string>, nodeOnly: boolean): string[] {
    const selected = new Set<string>();
    for (const raw of requested) {
        const id = testId(raw);
        const targets = Object.hasOwn(aliases, id) ? aliases[id] || [] : [id];
        if (!targets.length) throw new Error('Empty test alias: ' + id);
        for (const target of targets) {
            if (!entries.has(target)) throw new Error('No such node test: ' + target);
            selected.add(target);
        }
    }
    return [...entries].filter(([id]) => (!requested.length || selected.has(id)) && (!nodeOnly || !chrome.has(id)))
        .map(([, file]) => file);
}
/* the test id of a changed repository path that is a top-level test source or runtime file, else null */
export function changedTestId(repoPath: string): string | null {
    if (!repoPath.startsWith(PREFIX)) return null;
    const name = repoPath.slice(PREFIX.length);
    if (name.includes('/') || !/\.(?:[cm]?ts|tsx|cjs|js)$/.test(name) || /\.d\.[cm]?ts$/.test(name)) return null;
    return testId(name);
}
