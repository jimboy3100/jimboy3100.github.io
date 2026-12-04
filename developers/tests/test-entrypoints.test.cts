/* The node test identity of run.js --node and developers/tools/verify.js (lib/test-entrypoints.ts):
 * the registered .cjs outputs of the native test generator are discovered next to the classic .js
 * tests, a missing registered output, an unregistered .cjs and two runtime files of one test fail,
 * retired aliases and explicit extensions resolve, and a failing .cjs suite fails its process. The
 * synthetic part runs in a temporary folder; the last part checks the real developers/tests. */
'use strict';
import assert = require('node:assert/strict');
import fs = require('node:fs');
import os = require('node:os');
import path = require('node:path');
import cp = require('node:child_process');
import h = require('./lib/test-entrypoints');

const suites = ['bot-update-check.test', 'public-media.test', 'public-server-status.test', 'public-theme.test'];

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-test-discovery-'));
try {
    const outputs = ['run.js', 'old.js', 'retired.js', ...suites.map(n => n + '.cjs')];
    const aliases = { retired: ['old', 'public-media.test'] };
    fs.mkdirSync(path.join(dir, 'fixtures'));
    fs.writeFileSync(path.join(dir, 'fixtures', 'generated.json'), JSON.stringify({
        generators: [{ id: 'native-typescript-tests',
            outputs: [...outputs, 'lib/helper.js'].map(p => 'developers/tests/' + p) }]
    }));
    for (const file of outputs) fs.writeFileSync(path.join(dir, file), 'process.exit(0);\n');
    /* the former discovery (.js only) left the four suites out */
    const old = fs.readdirSync(dir).filter(p => p.endsWith('.js'));
    assert.equal(old.filter(p => suites.some(n => p.startsWith(n))).length, 0);
    const entries = h.discoverTestEntries(dir, aliases);
    assert.equal(entries.size, 5);
    assert.equal(entries.has('run'), false);
    assert.equal(entries.has('retired'), false);
    for (const id of suites) {
        assert.equal(entries.get(id), id + '.cjs');
        for (const ext of ['.cts', '.cjs']) {
            assert.equal(h.changedTestId('developers/tests/' + id + ext), id);
            assert.deepEqual(h.selectTestEntries(entries, aliases, [id + ext], new Set(), false), [id + '.cjs']);
        }
    }
    assert.equal(h.changedTestId('developers/tests/lib/test-entrypoints.ts'), null);
    assert.equal(h.changedTestId('developers/tests/probes/probes.d.ts'), null);
    assert.equal(h.changedTestId('developers/tests/README.md'), null);
    assert.equal(h.changedTestId('developers/tests/loadorder.ts'), 'loadorder');
    assert.deepEqual(h.selectTestEntries(entries, aliases, ['retired', 'public-media.test'], new Set(), false),
        ['old.js', 'public-media.test.cjs']);
    assert.equal(h.selectTestEntries(entries, aliases, [], new Set(['old']), true).length, 4);
    assert.throws(() => h.selectTestEntries(entries, aliases, ['nosuch'], new Set(), false), /No such node test: nosuch/);
    assert.throws(() => h.testId('../escape.js'), /Invalid test name/);
    /* a failing .cjs suite fails its process (the status run.js and verify.js read) */
    const failing = path.join(dir, 'public-theme.test.cjs');
    fs.writeFileSync(failing, "require('node:test').test('synthetic failure', () => { throw Error('failure'); });\n");
    assert.equal(cp.spawnSync(process.execPath, [failing], { encoding: 'utf8' }).status, 1);
    fs.unlinkSync(failing);
    assert.throws(() => h.discoverTestEntries(dir, aliases), /Missing generated test: public-theme\.test\.cjs/);
    fs.writeFileSync(failing, 'process.exit(0);\n');
    fs.writeFileSync(path.join(dir, 'stray.test.cjs'), 'process.exit(0);\n');
    assert.throws(() => h.discoverTestEntries(dir, aliases), /Unregistered CommonJS test: stray\.test\.cjs/);
    fs.unlinkSync(path.join(dir, 'stray.test.cjs'));
    fs.writeFileSync(path.join(dir, 'public-theme.test.js'), '');
    assert.throws(() => h.discoverTestEntries(dir, aliases), /Ambiguous test entry: public-theme\.test/);
    assert.throws(() => h.registeredTestOutputs({ generators: [] }), /Expected one native-typescript-tests owner/);
    assert.throws(() => h.registeredTestOutputs({ generators: [{ id: 'native-typescript-tests', outputs: ['a', 'a'] }] }),
        /Duplicate native test output/);
} finally {
    fs.rmSync(dir, { recursive: true, force: true });
}

/* the real developers/tests: the four suites and this test, once each, as their registered .cjs */
const features = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'features.json'), 'utf8')) as
    { legacyTestAliases?: Record<string, string[]> };
const real = h.discoverTestEntries(__dirname, features.legacyTestAliases || {});
for (const id of [...suites, 'test-entrypoints.test']) assert.equal(real.get(id), id + '.cjs');
assert.equal([...real.values()].filter(f => f.endsWith('.cjs')).length >= suites.length + 1, true);
assert.equal(real.has('run') || real.has('smoke') || real.has('crlf'), false);
console.log('test-entrypoint regression ok (' + real.size + ' node tests, ' +
    [...real.values()].filter(f => f.endsWith('.cjs')).length + ' CommonJS)');
