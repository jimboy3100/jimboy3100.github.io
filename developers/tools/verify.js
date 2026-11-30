#!/usr/bin/env node
/* Feature verification (owner plan "new 7", 12: feature-level verification commands): runs the
 * focused quick node tests of one or more features, from developers/tests/fixtures/features.json.
 *
 *   node developers/tools/verify.js <feature> [<feature> ...]   e.g. multibox, world, render
 *   node developers/tools/verify.js --changed [--base <ref>]     the features whose files changed since
 *                                                                the branch left origin/master (committed,
 *                                                                in the working tree or new)
 *   node developers/tools/verify.js --list                       the features and their tests
 *   --chrome   also the feature's headless Chrome tests (never without it)
 *   --dry      only print what would run
 *
 * Each test runs once (one after another, each at most 120 s) and prints its time. No test runner,
 * smoke run or benchmark is started here (developers/tests/run.js is for full runs). */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const { globMatcher, changedFiles } = require('../audit/inventory');
const ROOT = path.join(__dirname, '..', '..');
const TESTS = path.join(ROOT, 'developers', 'tests');
const { features } = JSON.parse(fs.readFileSync(path.join(TESTS, 'fixtures', 'features.json'), 'utf8'));
const argv = process.argv.slice(2);
const flag = (f) => argv.indexOf(f) !== -1;
const baseAt = argv.indexOf('--base');
const base = baseAt !== -1 ? argv[baseAt + 1] : 'origin/master';
const names = argv.filter((a, i) => a[0] !== '-' && !(baseAt !== -1 && i === baseAt + 1));

if (flag('--list') || (!names.length && !flag('--changed'))) {
    for (const [n, f] of Object.entries(features)) console.log(n + ': ' + f.tests.join(', ') + (f.chrome ? '  [--chrome: ' + f.chrome.join(', ') + ']' : ''));
    if (!flag('--list')) { console.log('\nusage: node developers/tools/verify.js <feature> ... | --changed [--base <ref>] [--chrome] [--dry]'); process.exit(1); }
    process.exit(0);
}
let pick = names;
const unknown = pick.filter((n) => !features[n]);
if (unknown.length) { console.log('unknown feature: ' + unknown.join(', ') + ' (node developers/tools/verify.js --list)'); process.exit(1); }
if (flag('--changed')) {
    const changed = changedFiles(ROOT, base);
    const hit = new Set(pick), loose = [];
    for (const p of changed) {
        let any = false;
        for (const [n, f] of Object.entries(features)) if (globMatcher(f.paths)(p)) { hit.add(n); any = true; }
        if (!any) loose.push(p);
    }
    console.log(changed.length + ' changed file(s) since ' + base + ' -> ' + (hit.size ? [...hit].join(', ') : 'no feature'));
    if (loose.length) console.log('not in any feature (add their paths to developers/tests/fixtures/features.json if they have tests): ' + loose.slice(0, 10).join(', ') + (loose.length > 10 ? ', ...' : ''));
    pick = [...hit];
}
const list = [];
for (const n of pick) for (const t of features[n].tests.concat(flag('--chrome') ? features[n].chrome || [] : [])) if (list.indexOf(t) === -1) list.push(t);
const missing = list.filter((t) => !fs.existsSync(path.join(TESTS, t + '.js')));
if (missing.length) { console.log('missing test file(s) in developers/tests: ' + missing.join(', ') + ' (fix developers/tests/fixtures/features.json)'); process.exit(1); }
if (!list.length) { console.log('nothing to run'); process.exit(0); }
if (flag('--dry')) { console.log('would run: ' + list.join(', ')); process.exit(0); }

const t0 = Date.now();
const bad = [];
for (const t of list) {
    const s = Date.now();
    const r = cp.spawnSync(process.execPath, [path.join(TESTS, t + '.js')], { cwd: ROOT, encoding: 'utf8', timeout: 120000 });
    const ok = r.status === 0;
    console.log((ok ? 'ok   ' : 'FAIL ') + t + ' (' + (Math.round((Date.now() - s) / 100) / 10) + ' s)');
    if (!ok) { bad.push(t); console.log(((r.stdout || '') + (r.stderr || '') + (r.error ? r.error.message : '')).trim().split('\n').slice(-12).map((l) => '       ' + l).join('\n')); }
}
console.log((list.length - bad.length) + ' of ' + list.length + ' ok in ' + Math.round((Date.now() - t0) / 100) / 10 + ' s' + (bad.length ? ': FAIL ' + bad.join(', ') : ''));
process.exit(bad.length ? 1 : 0);
